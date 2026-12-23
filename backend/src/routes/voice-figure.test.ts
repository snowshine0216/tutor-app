import { ON } from '../figures/feature';
// T107 review #4: the real path from the photo grade to the voice save. The browser hands the voice tools only what
// voiceSheetOf (shared, used by gradeForTool) keeps; the server alone knows which occurrences were visual.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { voiceSheetOf, type GradedItem } from '@tutor/shared';
type GradeResult = Parameters<typeof voiceSheetOf>[0] & { items: (GradedItem & { occ?: number })[] };
import { fakeProvider } from '../brain/fake';
import { voiceSave } from '../figures/bind';
import { stageFigure } from '../figures/store';
import { png } from '../figures/test-images';
import { listAttempts } from '../memory/attempts';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { makeTools, type ToolDeps } from '../voice/tools/runner';

const item = (n: number, q: string, figure?: object) => ({ n, question: q, student_answer: '4', correct_answer: '4', is_correct: true, read_confidence: 0.95, ...(figure ? { figure } : {}) });
const REGION = { kind: 'diagram', regions: [{ x: 0.1, y: 0.1, w: 0.4, h: 0.3 }] };
const reply = JSON.stringify({ subject: 'math', title: '观察物体', items: [item(1, '数一数，A有几个正方体？', REGION), item(2, '数一数，B有几个正方体？', { kind: 'uncertain' }), item(3, '2 + 2 =')] });

// Runs check_homework through the real tools: what the voice model was told, and the tools whose flush saves.
const checkHomework = async (db: ReturnType<typeof openDb>, graded: GradeResult) => {
  const sheet = voiceSheetOf(graded);
  const heard: string[] = [];
  const deps: ToolDeps = { askBrowser: async () => ({ ok: true, sheet }), practice: async () => { throw new Error('no'); }, learner: () => ({}) as never, save: voiceSave(db, true), show: () => undefined, explain: async () => [], heard: () => heard.join('') };
  const tools = makeTools(deps);
  const [r] = await tools.run([{ callId: 'c1', name: 'check_homework', args: {} }]);
  return { tools, voicePayload: JSON.stringify(r.output) };
};

describe('T107 review #4: voice homework records a missing figure through the real grade → tool → database path', () => {
  it('T107 review #4: an uncertain figure is saved missing, a diagram with a staged crop binds it, text stays text', { meta: { guards: ['R195.1'] } }, async () => {
    const db = openDb(':memory:');
    const config = testConfig({ FIGURES_ENABLED: '1' });
    const app = await buildServer({ config, db, brainFor: () => ({ provider: fakeProvider([reply]), effort: 'off' }), pickBrain: () => ({ missing: 'X' }) });
    const graded = (await app.inject({ method: 'POST', url: '/api/grade', payload: { image: 'AAA', mime: 'image/jpeg' } })).json() as GradeResult;
    const dir = mkdtempSync(join(tmpdir(), 'tutor-test-vf-'));
    const crop = stageFigure(db, dir, { scope: graded.worksheetId, occ: graded.items[0].occ!, bytes: png(3), mime: 'image/png' }, new Date()); // the diagram uploads; the uncertain one never does
    const { tools, voicePayload } = await checkHomework(db, graded);
    for (const secret of ['"occ"', 'visual', 'figure', 'regions', 'fig_']) expect(voicePayload).not.toContain(secret);
    tools.flush();
    const byQuestion = new Map(listAttempts(db, ON).map((a) => [a.question, a.figure]));
    expect(byQuestion.get('数一数，A有几个正方体？')).toMatchObject({ available: true, key: `${graded.worksheetId}|0||${crop.hash}` });
    expect(byQuestion.get('数一数，B有几个正方体？')).toMatchObject({ available: false, missing: true });
    expect(byQuestion.get('2 + 2 =')).toBeUndefined();
    await app.close();
  });
});
