import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { expectLinearGrowth } from '../../../shared/src/test-growth';
import { calculatorConflict } from '../memory/calculator';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';

const makeWorld = async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'tutor-t157-parts-'));
  const db = openDb(':memory:');
  const app = await buildServer({ db, config: testConfig({ dataDir }), brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });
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

const SUM_FORMS = [
  '1. 3+4=（___）', '1、3+4=（ ）', '① 3+4=（___）', '3+4=［ ］', '3+4=--',
  '3+4=（ ）！', '3+4=▢', '3+4=⬜', '3+4=––', '3+4=－－',
] as const;

const UNIT_ANSWERS = ['7个', '7。', '7 个', '7只', '7．'] as const;
const NON_UNIT_ANSWERS = ['7十', '7分', '7点'] as const;
const CMP_FORMS = ['3+4○8。', '3+4○8．', '1. 3+4○8', '① 3+4 ○ 8 ', '3+4○8？', '3+4◯8', '3+4〇8'] as const;

const checkSumAndNumberingCases = async (w: World, seedId: string) => {
  await expectRefused(w, seedId, '1. 3+4= 5.3', { question: '1. 3+4=（___）', kind: 'right', student: '5.3', correct: '5.3' });
  for (const question of SUM_FORMS) {
    await expectRefused(w, seedId, `${question} wrong 9`, { question, kind: 'right', student: '9', correct: '7' });
    await expectAccepted(w, seedId, `${question} right 7`, { question, kind: 'right', student: '7', correct: '7' });
  }
  await expectRefused(w, seedId, 'saved 9', { question: '3+4=［ ］', kind: 'saved', student: '', correct: '9' });
  await expectAccepted(w, seedId, 'saved empty', { question: '3+4=［ ］', kind: 'saved', student: '', correct: '' });
  await expectAccepted(w, seedId, 'saved 7个', { question: '3+4=［ ］', kind: 'saved', student: '', correct: '7个' });
};

const checkUnitAndCompareCases = async (w: World, seedId: string) => {
  for (const ans of UNIT_ANSWERS) {
    await expectAccepted(w, seedId, `unit right ${ans}`, { question: '3+4=（___）', kind: 'right', student: ans, correct: '7' });
    await expectRefused(w, seedId, `unit wrong ${ans}`, { question: '3+4=（___）', kind: 'wrong', student: ans, correct: '7' });
  }
  for (const ans of NON_UNIT_ANSWERS) {
    await expectRefused(w, seedId, `non-unit right ${ans}`, { question: '3+4=（___）', kind: 'right', student: ans, correct: '7' });
  }
  for (const question of CMP_FORMS) {
    await expectRefused(w, seedId, `cmp > ${question}`, { question, kind: 'right', student: '>', correct: '<' });
    await expectAccepted(w, seedId, `cmp < ${question}`, { question, kind: 'right', student: '<', correct: '<' });
  }
};

const checkQuestionOnlyPatch = async (w: World) => {
  const id = randomUUID();
  expect((await postJson(w, { id, question: '3+4=（___）', kind: 'right', student: '7', correct: '7' })).statusCode).toBe(200);
  const before = (await getRow(w, id)).json();
  const res = await patchJson(w, id, { question: '3+5=［ ］', kind: 'right', student: '7', correct: '7', right: true });
  expect(res.statusCode).toBe(400);
  expect(res.json().code).toBe('calculator_conflict');
  expect((await getRow(w, id)).json()).toEqual(before);
};

const UNJUDGED: ReadonlyArray<readonly [string, string]> = [
  ['17÷5=（ ）……（ ）', '3……2'], ['8=（ ）（ ）', '3 5'], ['8=（ ）+（ ）', '3+5'],
  ['8=( )( )', '3 5'], ['8=[ ][ ]', '3 5'], ['8=［ ］［ ］', '3 5'], ['8=【 】【 】', '3 5'],
  ['3+4=2+□', '5'], ['（ ）+4=7', '3'], ['3+4=（ ）个', '7'],
  ['小明有3个苹果，又买了4个，一共多少个？', '7'], ['7（ ）8', '<'],
  ['3+4=7', 'x'], ['1、2、3、（ ）', '4'], ['10=□+□', '3+7'], ['3+4○8○9', '<'],
];

const JUDGED_DECIMALS_AND_PARENS: ReadonlyArray<readonly [string, string]> = [
  ['1.3+4=', '5.3'], ['(1)+3=', '4'], ['(5)-3=', '2'],
  ['（5）－3=（ ）', '2'], ['(1) (2+3)×2=', '10'],
];

describe('T157 round 10 calculator parts check', () => {
  it('refuses wrong marks and accepts right answers for numbering, bracket, dash, unit and comparison forms across POST and PATCH', { meta: { guards: ['R399.4'] } }, async () => {
    const w = await makeWorld();
    try {
      const seedId = randomUUID();
      expect((await postJson(w, { id: seedId, question: '占位题', kind: 'wrong', student: '1', correct: '2', err: 'careless' })).statusCode).toBe(200);
      await checkSumAndNumberingCases(w, seedId);
      await checkUnitAndCompareCases(w, seedId);
      await checkQuestionOnlyPatch(w);
    } finally { await w.close(); }
  });

  it('leaves multi-blank, equation, unit and word-problem forms unjudged while checking decimals and parenthesised sums', { meta: { guards: ['R399.6'] } }, () => {
    for (const [question, answer] of UNJUDGED) {
      expect(calculatorConflict({ subject: 'math', question, student: answer, correct: answer, right: true }, 'right'), `unjudged right ${question}`).toBe(false);
      expect(calculatorConflict({ subject: 'math', question, student: answer, correct: answer, right: false }, 'wrong'), `unjudged wrong ${question}`).toBe(false);
    }
    for (const [question, answer] of JUDGED_DECIMALS_AND_PARENS) {
      expect(calculatorConflict({ subject: 'math', question, student: answer, correct: answer, right: true }, 'right'), `judged ok ${question}`).toBe(false);
      expect(calculatorConflict({ subject: 'math', question, student: '99', correct: answer, right: true }, 'right'), `judged bad ${question}`).toBe(true);
    }
  });

  it('answers strings of 4,000 marks within 200 ms', { meta: { guards: ['R399.7'] } }, () => {
    const result = expectLinearGrowth((n) => {
      for (const piece of ['?', ' ', '(', '1、', '7个']) {
        calculatorConflict({ subject: 'math', question: `1=${piece.repeat(n)}x`, student: piece.repeat(n), correct: '7', right: true }, 'right');
      }
    }, { start: 1000, maxN: 4000, label: 'calculatorConflict' });
    expect(result.ratio).toBeLessThanOrEqual(9);
  });
});
