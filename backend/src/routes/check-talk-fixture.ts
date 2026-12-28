import { rmSync } from 'node:fs';
import { expect, onTestFinished } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import type { fakeVoice } from '../voice/fake-provider';

const question = '13 - 8 = □';
export const grade = JSON.stringify({ subject: 'math', title: '减法', items: [
  { question, student_answer: '6', correct_answer: '5', accepted_answers: ['五'], is_correct: false,
    check: { kind: 'arith', expr: '13-8' }, explain_zh: '答案是 5。' },
] });

const count = (expr: string, expected: number) => ({ kind: 'calc', expr, expected });
export const accepted = (...answers: string[]) => ({ kind: 'accepted', accepted: answers });
export const plan = JSON.stringify({ noteFits: false, noteId: null, steps: [
  { goal: '看个位', question: '13 的个位是 3，3 够减 8 吗？', check: accepted('不够'),
    hint: '3 比 8 小吗？', hintCheck: accepted('小'), together: '不够减。' },
  { goal: '算出来', question: '13 减 8 等于几？', check: count('13-8', 5),
    hint: '10 减去 8 剩下的 2，再加上 3，一共有几个？', hintCheck: count('2+3', 5), together: '13 − 8 = 5。' },
], closingQuestion: '你是先从哪个数里减的？' });

export const world = async (replies = [plan], sheet = grade, voice?: ReturnType<typeof fakeVoice>) => {
  const config = testConfig({ TUTOR_FOLLOWUP_ENABLED: undefined });
  const db = openDb(':memory:');
  const provider = fakeProvider([sheet, ...replies]);
  const brainFor = () => ({ provider, effort: 'off' as const });
  const app = await buildServer({ config, db, brainFor, pickBrain: brainFor, voice: voice && (() => voice.provider) });
  onTestFinished(async () => { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); });
  const post = async (url: string, payload: object) => {
    const reply = await app.inject({ method: 'POST', url, payload });
    expect(reply.statusCode).toBe(200);
    return reply.json();
  };
  const open = () => post('/api/grade', { image: 'test-photo', forCheck: true });
  const mark = (checkId: string) => post('/api/check/confirm', { checkId, edits: {} });
  const start = (checkId: string) => post('/api/check/talk/start', { checkId, item: 0 });
  const send = (checkId: string, session: string, event: object) => post('/api/check/talk/event', { checkId, item: 0, session, event });
  return { app, db, provider, post, open, mark, start, send };
};
