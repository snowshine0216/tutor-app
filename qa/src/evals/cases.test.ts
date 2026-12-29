import { resolveProfile } from '@tutor/shared';
import { describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testConfig } from '../../../backend/src/test-config';
import { openDb } from '../../../backend/src/store/db';
import { saveFixture } from '../../../backend/src/lab/fixtures';
import { runLab } from '../../../backend/src/lab/run';
import { labProfileKey, saveLabRuns } from '../../../backend/src/lab/store';
import { recordUsage } from '../../../backend/src/usage/ledger';
import { imageName } from '../../../backend/src/trace/images';
import { fakeProvider } from '../../../backend/src/brain/fake';
import type { BrainProvider } from '../../../backend/src/brain/types';
import { labReplies, loadSynthetic, openLab, realCases, SYNTHETIC_DIR } from './cases';
import { runCase } from './grading';
import { replayProvider } from './replies';

const NOW = () => new Date('2026-12-11T12:00:00Z');
const reply = (answers: string[]) => JSON.stringify({
  subject: 'math', title: 't', skipped: [],
  items: answers.map((a, i) => ({ n: i + 1, question: `${i + 1} + 1 =`, student_answer: a, read_confidence: 0.9, correct_answer: String(i + 2), is_correct: a === String(i + 2), skill: 'x' })),
});
const qwen = (replies: string[]): BrainProvider => ({ ...fakeProvider(replies, 'qwen3.8-flash'), id: 'qwen' });

describe('loadSynthetic: the committed synthetic set', () => {
  it('loads every case with a valid truth, and reads its photo only when asked', () => {
    const cases = loadSynthetic();
    expect(cases.map((c) => c.id)).toContain('s03-compare');
    expect(cases.length).toBeGreaterThanOrEqual(10);
    expect(cases[0].image().base64.length).toBeGreaterThan(1000);
  });

  it('refuses a case whose truth does not validate, naming the file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'eval-set-'));
    cpSync(SYNTHETIC_DIR, dir, { recursive: true });
    const f = join(dir, 's01-add.truth.json');
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), items: 'none' }));
    expect(() => loadSynthetic(dir)).toThrow(/s01-add\.truth\.json/);
  });
});

// A Lab like hers, built through the app's own Lab path in a temp dataDir.
const makeLab = async () => {
  const { dataDir } = testConfig();
  const db = openDb(join(dataDir, 'tutor.sqlite'));
  const truth = [{ n: 1, question: '1 + 1 =', answer: '2' }, { n: 2, question: '2 + 1 =', answer: '3' }];
  saveFixture(db, dataDir, { image: Buffer.from('photo').toString('base64'), mime: 'image/jpeg', subject: 'math', truth }, { id: 'fx1', ts: 1 });
  saveFixture(db, dataDir, { image: 'eA==', mime: 'image/jpeg', subject: 'math', truth: [] }, { id: 'unlabelled', ts: 2 });
  const lab = (runId: string, base64: string, ts: number, opts: { fixtureId?: string; keep?: boolean } = {}) => {
    const picks = { qwen: qwen(['oops', reply(['2', '8'])]), deepseek: fakeProvider([reply(['2', '3'])]) };
    return runLab(
      { pick: (c) => ({ provider: picks[c.provider], effort: c.effort }), record: (r) => recordUsage(db, r), now: () => new Date(ts),
        keepImage: opts.keep === false ? undefined : imageName, profile: resolveProfile() },
      { runId, image: { mime: 'image/jpeg', base64 }, subject: 'math', choices: [{ provider: 'qwen', effort: 'low' }, { provider: 'deepseek', effort: 'off' }] },
    ).then((columns) => saveLabRuns(db, { runId, ts, fixtureId: opts.fixtureId ?? null, columns, profileKey: labProfileKey(resolveProfile()) }));
  };
  const photo = Buffer.from('photo').toString('base64');
  await lab('run-a', photo, 10); // the same photo, compared in the Lab before she labelled it
  await lab('run-b', photo, 20, { fixtureId: 'fx1' }); // run again from the fixture
  await lab('run-c', 'eA==', 30); // a photo nobody labelled: not an eval case
  await lab('run-d', photo, 40, { keep: false }); // an old run from before the trace kept photo names: cannot be linked
  db.close();
  return dataDir;
};

describe('the real set, read in place from the Lab (QD4)', () => {
  it('names the --data flag when there is no Lab database', () => {
    expect(() => openLab(mkdtempSync(join(tmpdir(), 'no-lab-')))).toThrow(/--data/);
  });

  it('opens the database read-only: a write fails and the file is unchanged', async () => {
    const dataDir = await makeLab();
    const file = join(dataDir, 'tutor.sqlite');
    const before = readFileSync(file);
    const db = openLab(dataDir);
    realCases(db); labReplies(db);
    expect(() => db.exec("DELETE FROM lab_fixtures")).toThrow(/readonly/i);
    db.close();
    expect(readFileSync(file).equals(before)).toBe(true);
    expect(statSync(file).size).toBe(before.length);
  });

  it('every labelled photo is a case; the photo is read only when a live run asks', async () => {
    const db = openLab(await makeLab());
    const cases = realCases(db);
    expect(cases.map((c) => c.id)).toEqual(['real-fx1']);
    expect(cases[0].truth.items.map((it) => it.answer)).toEqual(['2', '3']);
    expect(cases[0].truth.items.map((it) => it.question)).toEqual(['1 + 1 =', '2 + 1 =']); // T52: labels pair by question text
    expect(Buffer.from(cases[0].image().base64, 'base64').toString()).toBe('photo');
  });

  it('every Lab column on the same photo as a label is a recorded run (linked by photo, before or after labelling)', async () => {
    const db = openLab(await makeLab());
    const { recorded } = labReplies(db);
    expect(recorded.map((r) => [r.case, r.provider, r.model, r.effort, r.repeat, r.calls.length])).toEqual([
      ['real-fx1', 'qwen', 'qwen3.8-flash', 'low', 0, 2],
      ['real-fx1', 'deepseek', 'deepseek-flash', 'off', 0, 1],
      ['real-fx1', 'qwen', 'qwen3.8-flash', 'low', 1, 2],
      ['real-fx1', 'deepseek', 'deepseek-flash', 'off', 1, 1],
    ]);
  });

  it('replaying a recorded Lab run gives the Lab\'s own readings', { meta: { guards: ['R355.10'] } }, async () => {
    const db = openLab(await makeLab());
    const { recorded } = labReplies(db);
    expect(recorded[0].calls[0]).toMatchObject({ text: 'oops', usage: { inputTokens: 1000, outputTokens: 500 } });
    const [c] = realCases(db);
    const runs = await Promise.all(recorded.slice(0, 2).map((r) => runCase({ provider: replayProvider(r), effort: r.effort as 'low', c, repeat: 0, now: NOW, replay: true })));
    expect(runs.map((x) => x.run.items.map((it) => it.student_answer))).toEqual([['2', '8'], ['2', '3']]);
  });

  it('names a Lab run on a labelled photo whose reply text was not kept', async () => {
    const { dataDir } = testConfig();
    const db = openDb(join(dataDir, 'tutor.sqlite'));
    saveFixture(db, dataDir, { image: 'eA==', mime: 'image/jpeg', subject: 'math', truth: [{ n: 1, answer: '2' }] }, { id: 'fx2', ts: 1 });
    recordUsage(db, { ts: 5, kind: 'brain', provider: 'qwen', model: 'qwen3.8-flash', effort: 'low', purpose: 'lab', ref: 'old', cost: 0, currency: 'CNY', ok: true,
      meta: { prompt: 'p', images: [imageName({ mime: 'image/jpeg', base64: 'eA==' })] } });
    db.close();
    const { recorded, incomplete } = labReplies(openLab(dataDir));
    expect(recorded).toEqual([]);
    expect(incomplete).toEqual(['real-fx2: Lab run old (qwen3.8-flash/low) kept no reply text']);
  });
});
