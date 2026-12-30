import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';

const makeWorld = async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'tutor-t172-wide-'));
  const db = openDb(':memory:');
  const app = await buildServer({ db, config: testConfig({ dataDir, TUTOR_FOLLOWUP_ENABLED: '1' }), brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });
  return { app, close: async () => { await app.close(); db.close(); rmSync(dataDir, { recursive: true, force: true }); } };
};
type World = Awaited<ReturnType<typeof makeWorld>>;

const basePost = (over: Record<string, unknown>) => ({
  id: randomUUID(), kind: 'right', subject: 'math', day: '2026-12-20',
  question: '3+4=', student: '7', correct: '7', err: '', topics: [] as number[], ...over,
});
const basePatch = (over: Record<string, unknown>) => ({
  subject: 'math', skill: '未分类', day: '2026-12-20',
  question: '3+4=', student: '7', correct: '7', right: true, err: '', kind: 'right', ...over,
});

const postJson = (w: World, over: Record<string, unknown>) =>
  w.app.inject({ method: 'POST', url: '/api/attempts/added', payload: basePost(over) });
const patchJson = (w: World, id: string, over: Record<string, unknown>) =>
  w.app.inject({ method: 'PATCH', url: `/api/attempts/${id}`, payload: basePatch(over) });
const getRow = (w: World, id: string) =>
  w.app.inject({ method: 'GET', url: `/api/attempts/${id}` });

const expectRefused = async (w: World, seedId: string, label: string, payload: Record<string, unknown>) => {
  const before = (await getRow(w, seedId)).json();
  const badId = randomUUID();
  const postRes = await postJson(w, { id: badId, ...payload });
  expect(postRes.statusCode, `POST ${label}`).toBe(400);
  expect(postRes.json().code, `POST code ${label}`).toBe('calculator_conflict');
  expect((await getRow(w, badId)).statusCode, `POST stored ${label}`).toBe(404);
  const patchRes = await patchJson(w, seedId, { ...payload, right: payload.kind === 'right' });
  expect(patchRes.statusCode, `PATCH ${label}`).toBe(400);
  expect(patchRes.json().code, `PATCH code ${label}`).toBe('calculator_conflict');
  expect((await getRow(w, seedId)).json(), `PATCH mutated ${label}`).toEqual(before);
};

const expectAccepted = async (w: World, seedId: string, label: string, payload: Record<string, unknown>) => {
  expect((await postJson(w, payload)).statusCode, `POST ok ${label}`).toBe(200);
  expect((await patchJson(w, seedId, { ...payload, right: payload.kind === 'right' })).statusCode, `PATCH ok ${label}`).toBe(200);
};

const F157_54_FORMS = ['（１）３＋４＝（ ）', '１、３＋４＝□', '3+4？', '3+4。'] as const;
const FULLWIDTH_OPS = ['3+4＝＊', '3+4＝／'] as const;
const ACCEPTED_UNITS = ['7（个）', '7(个)', '7分钟', '7cm', '7厘米'] as const;
const NON_UNITS = ['7十', '7半', '7点', '7分'] as const;

const checkUnitForm = async (w: World, seedId: string, question: string) => {
  for (const unit of ACCEPTED_UNITS) {
    await expectAccepted(w, seedId, `${question} ${unit} right`, { question, kind: 'right', student: unit, correct: '7' });
    await expectRefused(w, seedId, `${question} ${unit} wrong`, { question, kind: 'wrong', student: unit, correct: '7' });
  }
  for (const nonUnit of NON_UNITS) {
    await expectRefused(w, seedId, `${question} non-unit ${nonUnit}`, { question, kind: 'right', student: nonUnit, correct: '7' });
  }
};

const checkWideForm = async (w: World, seedId: string, question: string) => {
  await expectRefused(w, seedId, `${question} wrong 9`, { question, kind: 'right', student: '9', correct: '7' });
  await expectRefused(w, seedId, `${question} wrong ９`, { question, kind: 'right', student: '９', correct: '７' });
  await expectAccepted(w, seedId, `${question} right 7`, { question, kind: 'right', student: '7', correct: '7' });
  await expectAccepted(w, seedId, `${question} right ７`, { question, kind: 'right', student: '７', correct: '７' });
  await expectAccepted(w, seedId, `${question} wrong kind`, { question, kind: 'wrong', student: '９', correct: '７' });
  await expectAccepted(w, seedId, `${question} ７个 right`, { question, kind: 'right', student: '７个', correct: '7' });
  await expectRefused(w, seedId, `${question} ７个 wrong`, { question, kind: 'wrong', student: '７个', correct: '7' });
  await expectRefused(w, seedId, `${question} saved ９`, { question, kind: 'saved', student: '', correct: '９' });
  await expectAccepted(w, seedId, `${question} saved ７`, { question, kind: 'saved', student: '', correct: '７' });
  await expectAccepted(w, seedId, `${question} saved ７个`, { question, kind: 'saved', student: '', correct: '７个' });
};

describe('F157.54 full-width digits and trailing punctuation in calculator check', () => {
  it('WIDE: refuses wrong marks and accepts right answers and ７个 for F157.54 full-width forms across POST and PATCH', { meta: { guards: ['R398.14'] } }, async () => {
    const w = await makeWorld();
    try {
      const seedId = randomUUID();
      expect((await postJson(w, { id: seedId, question: '占位题', kind: 'wrong', student: '1', correct: '2', err: 'careless' })).statusCode).toBe(200);
      for (const question of F157_54_FORMS) await checkWideForm(w, seedId, question);
      await expectRefused(w, seedId, 'non-unit ７十', { question: '３＋４＝（ ）', kind: 'right', student: '７十', correct: '7' });
      await expectAccepted(w, seedId, 'unjudged 3+4=7。', { question: '3+4=7。', kind: 'right', student: '９', correct: '９' });
    } finally { await w.close(); }
  });

  it('WIDE: keeps full-width ＊ and ／ refused like main and accepts unit answers while leaving non-units refused across POST and PATCH', { meta: { guards: ['R398.17'] } }, async () => {
    const w = await makeWorld();
    try {
      const seedId = randomUUID();
      expect((await postJson(w, { id: seedId, question: '占位题', kind: 'wrong', student: '1', correct: '2', err: 'careless' })).statusCode).toBe(200);
      for (const question of FULLWIDTH_OPS) {
        await expectRefused(w, seedId, `${question} wrong 9`, { question, kind: 'right', student: '9', correct: '7' });
        await expectAccepted(w, seedId, `${question} right 7`, { question, kind: 'right', student: '7', correct: '7' });
      }
      for (const question of ['3+4=', '３＋４＝（ ）']) await checkUnitForm(w, seedId, question);
    } finally { await w.close(); }
  });
});
