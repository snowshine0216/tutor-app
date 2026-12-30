import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';

const tempDirs: string[] = [];
afterEach(() => tempDirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const makeWorld = async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'tutor-t157-blank-'));
  tempDirs.push(dataDir);
  const db = openDb(':memory:');
  const app = await buildServer({ db, config: testConfig({ dataDir, TUTOR_FOLLOWUP_ENABLED: '1' }), brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });
  return { app, close: async () => { await app.close(); db.close(); } };
};
type World = Awaited<ReturnType<typeof makeWorld>>;

const EMPTY_PLACE_QUESTIONS = [
  '3+4=()', '3+4=( )', '3+4=（ ）', '3+4=（　）', '3+4=(　 )', '3+4=（ ） ',
  '3+4=＿', '3+4=＿＿', '3+4=___', '３＋４＝＿＿', '３＋４＝（ ）', '３＋４＝（　　）',
  '3+4=(）', '3+4=（)', '3+4=？', '3+4=□', '3+(4)=（ ）',
];

const UNCHECKED_QUESTIONS = [
  '3+4=(7)', '3+4=（？）', '3+4=（a）', '3+4=（）元', '3+4=（）多少', '小明有3+4=（ ）颗糖',
];

const basePost = (over: Record<string, unknown>) => ({
  id: randomUUID(), kind: 'right', subject: 'math', day: '2026-12-20',
  question: '3+4=', student: '7', correct: '7', err: '', topics: [] as number[], ...over,
});
const basePatch = (over: Record<string, unknown>) => ({
  subject: 'math', skill: '未分类', day: '2026-12-20',
  question: '3+4=', student: '7', correct: '7', right: true, err: '', kind: 'right', ...over,
});

const postStatus = async (w: World, over: Record<string, unknown>) =>
  (await w.app.inject({ method: 'POST', url: '/api/attempts/added', payload: basePost(over) })).statusCode;
const patchStatus = async (w: World, id: string, over: Record<string, unknown>) =>
  (await w.app.inject({ method: 'PATCH', url: `/api/attempts/${id}`, payload: basePatch(over) })).statusCode;

const CASES: Array<{ kind: 'wrong' | 'right' | 'saved'; student: string; correct: string; right: boolean; status: number }> = [
  { kind: 'right', student: '9', correct: '7', right: true, status: 400 },
  { kind: 'wrong', student: '7', correct: '7', right: false, status: 400 },
  { kind: 'saved', student: '', correct: '9', right: false, status: 400 },
  { kind: 'right', student: '7', correct: '7', right: true, status: 200 },
  { kind: 'wrong', student: '9', correct: '7', right: false, status: 200 },
  { kind: 'saved', student: '', correct: '7', right: false, status: 200 },
  { kind: 'saved', student: '', correct: '', right: false, status: 200 },
];

const checkEmptyPlaces = async (w: World, seedId: string) => {
  for (const question of EMPTY_PLACE_QUESTIONS) {
    for (const c of CASES) {
      expect(await postStatus(w, { question, kind: c.kind, student: c.student, correct: c.correct }), `POST ${question} ${c.kind} s=${c.student} c=${c.correct}`).toBe(c.status);
      expect(await patchStatus(w, seedId, { question, kind: c.kind, student: c.student, correct: c.correct, right: c.right }), `PATCH ${question} ${c.kind} s=${c.student} c=${c.correct}`).toBe(c.status);
    }
  }
};

const checkUnchangedQuestions = async (w: World, seedId: string) => {
  for (const question of UNCHECKED_QUESTIONS) {
    expect(await postStatus(w, { question, kind: 'right', student: '9', correct: '9' }), `POST accept ${question}`).toBe(200);
    expect(await patchStatus(w, seedId, { question, kind: 'right', student: '9', correct: '9', right: true }), `PATCH accept ${question}`).toBe(200);
  }
  expect(await postStatus(w, { question: '3+(4)', kind: 'right', student: '9', correct: '7' })).toBe(400);
  expect(await postStatus(w, { question: '3+(4)', kind: 'right', student: '7', correct: '7' })).toBe(200);
  expect(await patchStatus(w, seedId, { question: '3+(4)', kind: 'right', student: '9', correct: '7', right: true })).toBe(400);
  expect(await patchStatus(w, seedId, { question: '3+(4)', kind: 'right', student: '7', correct: '7', right: true })).toBe(200);
};

describe('F157.39 trailing blank calculator check', () => {
  it('checks empty brackets and full-width underscores after = or ＝ across POST and PATCH for all three kinds', { meta: { guards: ['R394.48'] } }, async () => {
    const w = await makeWorld();
    try {
      const seedId = randomUUID();
      expect(await postStatus(w, { id: seedId, question: '占位题', kind: 'wrong', student: '1', correct: '2', err: 'careless' })).toBe(200);
      await checkEmptyPlaces(w, seedId);
      await checkUnchangedQuestions(w, seedId);
    } finally { await w.close(); }
  });
});
