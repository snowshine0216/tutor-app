import { OFF } from '../figures/feature';
// FIGURES_ENABLED off (the production default): the original-figure feature (T108) is inert. Every user-visible and stored
// outcome matches origin/main. Real routes, prompt builders, parsers and the voice payload; fake providers only.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { gradePrompt } from '../brain/prompts';
import { parseGrade } from '../brain/parse';
import { parseLesson, readPrompt } from '../brain/reading';
import { readingFor } from '../routes/voice';
import { listAttempts } from '../memory/attempts';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { voiceSave } from './bind';
import { qkeyOf } from './occurrences';
import { stageFigure } from './store';
import { png, b64 } from './test-images';
import { ATTEMPT, count, history, openWorld, postAttempts, seedOccurrence, type World } from './test-harness';
import { setup, done } from '../routes/learning-support';

const DIAGRAM = { kind: 'diagram', regions: [{ x: 0.1, y: 0.1, w: 0.4, h: 0.3 }] };
const gradeReply = JSON.stringify({ subject: 'math', title: '观察物体', items: [
  { n: 1, question: '数一数，A有几个正方体？', student_answer: '4', correct_answer: '4', is_correct: true, read_confidence: 0.95, figure: DIAGRAM },
  { n: 2, question: '2 + 2 =', student_answer: '4', correct_answer: '4', is_correct: true, read_confidence: 0.95 }] });
const readReply = JSON.stringify({ subject: 'math', questions: [{ sentence: '数一数，有几个正方体？', options: ['2', '4'], kind: 'choose', answer: '4',
  keywords: [], meaning: '数一数', prompt: '几个？', figure: DIAGRAM }] });
const FIGURE_TABLES = ['figures', 'attempt_figures', 'attempt_figure_sources', 'figure_occurrences', 'figure_occurrence_meta'];
const rowsIn = (db: World['db']) => FIGURE_TABLES.map((t) => (db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n);

let world: World | undefined;
afterEach(async () => { await world?.close(); world = undefined; });
const server = async (replies: string[], env: Record<string, string> = {}) => {
  const db = openDb(':memory:');
  const provider = fakeProvider(replies);
  const config = testConfig(env);
  const app = await buildServer({ config, db, brainFor: () => ({ provider, effort: 'off' }), pickBrain: () => ({ missing: 'X' }) });
  return { app, db, provider, config, close: async () => { await app.close(); db.close(); } };
};

describe('FIGURES_ENABLED off: config', () => {
  it('FIGURES_ENABLED off: /api/settings tells the page the flag state', async () => {
    const off = await server([]);
    expect((await off.app.inject('/api/settings')).json().features).toEqual({ figures: false, followup: false });
    await off.close();
    const on = await server([], { FIGURES_ENABLED: '1' });
    expect((await on.app.inject('/api/settings')).json().features).toEqual({ figures: true, followup: false });
    await on.close();
  });
});

describe('FIGURES_ENABLED off: prompts and parsers', () => {
  it('FIGURES_ENABLED off: the grading and reading prompts contain no figure-region text; on, they do', () => {
    expect(gradePrompt('math')).not.toMatch(/figure|diagram|region/i);
    expect(gradePrompt('auto')).not.toMatch(/figure|diagram|region/i);
    expect(readPrompt('')).not.toMatch(/figure|diagram|region/i);
    expect(gradePrompt('math', true)).toContain('"figure"');
    expect(readPrompt('', true)).toContain('"figure"');
  });
  it('FIGURES_ENABLED off: the parsers ignore figure fields; on, they keep them', () => {
    expect(parseGrade(gradeReply).items.every((i) => !('figure' in i))).toBe(true);
    expect(parseGrade(gradeReply, true).items[0].figure).toMatchObject({ kind: 'diagram' });
    expect(parseLesson(readReply).questions[0]).not.toHaveProperty('figure');
    expect(parseLesson(readReply, true).questions[0].figure).toMatchObject({ kind: 'diagram' });
  });
});

describe('FIGURES_ENABLED off: routes', () => {
  it('FIGURES_ENABLED off: POST /api/figures, PUT and GET /api/attempts/:id/figure return 404', async () => {
    const w = (world = await openWorld(testConfig({})));
    seedOccurrence(w, { scope: 'w1', occ: 1 });
    const staged = await w.app.inject({ method: 'POST', url: '/api/figures', payload: { scope: 'w1', occ: 1, mime: 'image/png', image: b64(png(1)) } });
    expect(staged.statusCode).toBe(404);
    expect((await w.app.inject({ method: 'PUT', url: '/api/attempts/a1/figure', payload: { ref: 'fig_x', occ: 1 } })).statusCode).toBe(404);
    expect((await w.app.inject('/api/attempts/a1/figure')).statusCode).toBe(404);
    expect(rowsIn(w.db)).toEqual([0, 0, 0, 1, 0]); // only the seeded occurrence; nothing staged
  });
  it('FIGURES_ENABLED off: grading sends no figure text, returns no figure or occurrence id and records no occurrence rows', async () => {
    const w = await server([gradeReply]);
    const res = (await w.app.inject({ method: 'POST', url: '/api/grade', payload: { image: 'AAA', mime: 'image/jpeg' } })).json();
    expect(w.provider.calls[0].prompt).not.toMatch(/figure|diagram/i);
    expect(res.features).toEqual({ figures: false });
    res.items.forEach((i: object) => { expect(i).not.toHaveProperty('figure'); expect(i).not.toHaveProperty('occ'); });
    expect(rowsIn(w.db)).toEqual([0, 0, 0, 0, 0]);
    await w.close();
  });
  it('FIGURES_ENABLED off: reading sends no figure text, returns no figure or source and records no occurrence rows', async () => {
    const { post, db, app, provider } = await setup([readReply]);
    const res = (await post('/api/read', { image: 'photo' })).json();
    expect(provider.calls[0].prompt).not.toMatch(/figure|diagram|region/i);
    expect(res.questions[0]).not.toHaveProperty('figure');
    expect(res).not.toHaveProperty('source');
    expect(rowsIn(db)).toEqual([0, 0, 0, 0, 0]);
    await done(app, db);
  });
  it('FIGURES_ENABLED off: a review or help save with a figure ref or a visual question writes no figure, marker or pending row', async () => {
    const { post, db, app } = await setup([readReply]);
    const { id } = (await post('/api/read', { image: 'photo' })).json();
    expect((await post('/api/read/review', { id, n: 1, figure: 'fig_unknown' })).statusCode).toBe(200);
    expect((await post('/api/read/ask', { id, question: '帮帮我', n: 1, figure: { missing: true } })).statusCode).toBe(200);
    expect(db.prepare('SELECT count(*) AS n FROM attempts').get()).toEqual({ n: 1 });
    expect(rowsIn(db)).toEqual([0, 0, 0, 0, 0]);
    await done(app, db);
  });
  it('FIGURES_ENABLED off: an attempt save ignores a figure binding, history rows have no figure field, the unknown diagram payload is still rejected', async () => {
    const w = (world = await openWorld(testConfig({})));
    expect((await postAttempts(w, [{ ...ATTEMPT, worksheetId: 'w1', figure: { missing: true, occ: 1 } }])).json()).toEqual({ saved: 1 });
    expect((await postAttempts(w, [{ ...ATTEMPT, worksheetId: 'w1', figure: { ref: 'fig_nope', occ: 9 } }])).statusCode).toBe(200);
    (await history(w)).rows.forEach((r: object) => expect(r).not.toHaveProperty('figure'));
    expect(rowsIn(w.db)).toEqual([0, 0, 0, 0, 0]);
    const rejected = await postAttempts(w, [{ ...ATTEMPT, diagram: { cubes: [[1]] } }]);
    expect([rejected.statusCode, rejected.json().code]).toEqual([400, 'figure_payload_rejected']);
  });
  it('FIGURES_ENABLED off: deleting an attempt does not touch the figure tables', async () => {
    const w = (world = await openWorld(testConfig({})));
    await postAttempts(w, [{ ...ATTEMPT }]);
    const id = (await history(w)).rows[0].id;
    expect((await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [id] } })).json()).toEqual({ deleted: 1 });
    expect(rowsIn(w.db)).toEqual([0, 0, 0, 0, 0]);
  });
});

describe('FIGURES_ENABLED off: voice and cleanup', () => {
  it('FIGURES_ENABLED off: a voice save binds no crop and records no missing or pending marker', () => {
    const db = openDb(':memory:');
    stageFigure(db, testConfig({}).dataDir, { scope: 'w1', occ: 0, bytes: png(1), mime: 'image/png' }, new Date()); // staged earlier, with the flag on
    db.prepare('INSERT INTO figure_occurrences (scope, occ, seq, n, part, qkey) VALUES (?,?,?,?,?,?)').run('w1', 0, 0, 1, '', qkeyOf('数一数，有几个正方体？'));
    db.prepare('INSERT INTO figure_occurrence_meta (scope, occ, visual, recorded) VALUES (?,?,?,?)').run('w1', 0, 1, 1);
    voiceSave(db, false)([{ ...ATTEMPT, worksheetId: 'w1', source: 'homework' } as never], [{ occ: 0, n: 1, part: '' }]);
    expect(listAttempts(db, OFF)).toHaveLength(1);
    expect(listAttempts(db, OFF)[0].figure).toBeUndefined();
    expect((db.prepare('SELECT count(*) AS n FROM attempt_figures').get() as { n: number }).n).toBe(0);
  });
  it('FIGURES_ENABLED off: the voice reading payload has the same allowlist and no figure text', () => {
    const page = { lesson: { id: 'l', subject: 'math', points: [], questions: [{ n: 1, sentence: '数一数', options: [], keywords: [], meaning: 'm', prompt: 'p?', figure: DIAGRAM, answer: '4' }] }, turns: [], staged: 'fig_secret' };
    const payload = readingFor(page as never);
    ['figure', 'regions', 'fig_secret', '"answer"'].forEach((s) => expect(payload).not.toContain(s));
  });
  it('FIGURES_ENABLED off: the startup and interval cleanup sweep does not run; on, it does', async () => {
    const scheduled: number[] = [];
    const schedule = (_fn: () => void, ms: number) => { scheduled.push(ms); return { unref: () => undefined }; };
    const open = async (env: Record<string, string>) => (await openWorld(testConfig(env), { schedule })).close();
    await open({});
    expect(scheduled).toEqual([]);
    await open({ FIGURES_ENABLED: '1' });
    expect(scheduled).toHaveLength(1);
  });
  it('FIGURES_ENABLED off: the startup sweep leaves an expired staged file alone', async () => {
    const config = testConfig({});
    const db = openDb(join(config.dataDir, 'tutor.db'));
    const old = stageFigure(db, config.dataDir, { scope: 'w1', occ: 0, bytes: png(1), mime: 'image/png' }, new Date('2020-01-01'));
    const app = await buildServer({ db, config, brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });
    expect(existsSync(join(config.dataDir, 'figures', old.file))).toBe(true);
    expect(readdirSync(join(config.dataDir, 'figures'))).toHaveLength(1);
    await app.close(); db.close();
  });
});
