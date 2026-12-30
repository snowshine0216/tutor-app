import { describe, expect, it } from 'vitest';
import { resolveProfile } from '@tutor/shared';
import type { BrainProvider, CompleteRequest } from '../brain/types';
import { explainSheet } from '../memory/explain-notes';
import { listKnowledge, saveKnowledge } from '../memory/knowledge';
import { buildServer } from '../server';
import { saveSettings } from '../settings/repo';
import { DEFAULT_SETTINGS } from '../settings/schema';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';

const capturing = (replies: readonly string[]) => {
  const requests: Omit<CompleteRequest, 'attemptTracker' | 'signal'>[] = [];
  const next = { i: 0 };
  const provider: BrainProvider = {
    id: 'deepseek', model: 'deepseek-flash',
    complete: async ({ attemptTracker: _a, signal: _s, ...req }) => {
      requests.push(req);
      const text = replies[next.i++] ?? JSON.stringify({ items: [{ i: 0, explain_zh: '好', hint_zh: '想想？' }] });
      return { text, latencyMs: 1, usage: { inputTokens: 10, outputTokens: 10, cachedInputTokens: 0 } };
    },
  };
  return { provider, requests };
};

const seedDb = () => {
  const db = openDb(':memory:');
  saveKnowledge(db, {
    subject: 'math', topic: '平十法', state: 'learned',
    note: '13 减 8 先减 3 到 10，再减 5 得 5。', pitfalls: '忘减第二部分',
  }, false, 1);
  saveKnowledge(db, {
    subject: 'math', topic: '认识钟表', state: 'review',
    note: '分针指 12，时针指几就是几时。', pitfalls: '看反指针',
  }, false, 2);
  saveSettings(db, { ...DEFAULT_SETTINGS, age: 7, grade: 'g1', textbook: '人教版', learnerNote: '喜欢小猫画图' });
  return db;
};

const SHEET_REPLIES = (noteId: number) => [
  JSON.stringify({ items: [{ i: 0, notes: [noteId] }] }),
  JSON.stringify({ items: [{ i: 0, notes: [] }] }),
  JSON.stringify({ items: [
    { i: 0, explain_zh: '13 先减 3 是 10。10 再减 5 是 5。答案是 5。', hint_zh: '13 先减几到 10？' },
    { i: 1, explain_zh: '分针指 12，时针指 3 是 3 时。答案是 3 时。', hint_zh: '分针指着哪个数？' },
  ] }),
];

const SHEET_ITEMS = [
  { question: '13 - 8 = □', student: '6', correct: '5', skill: '20以内的退位减法', options: ['4', '5', '6'] },
  { question: '时针指 3，分针指 12，是几时？', student: '12时', correct: '3时', skill: '认识钟表' },
];

const PROFILE_SETTINGS = { age: 7, grade: 'g1', textbook: '人教版', learnerNote: '喜欢小猫画图' } as const;

describe('PATH: explainSheet matches POST /api/explain byte for byte', () => {
  it('sends identical pick and explain requests for a sheet with notes and a profile', { meta: { guards: ['R374.1'] } }, async () => {
    const db = seedDb();
    const notes = listKnowledge(db);
    const replies = SHEET_REPLIES(notes.find((n) => n.topic === '平十法')!.id);
    const routeCap = capturing(replies);
    const app = buildServer({ config: testConfig({}), db, pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ provider: routeCap.provider, effort: 'low' }) });
    const res = await (await app).inject({ method: 'POST', url: '/api/explain', payload: { worksheetId: 's1', subject: 'math', items: SHEET_ITEMS } });
    expect(res.statusCode).toBe(200);
    const evalCap = capturing(replies);
    const out = await explainSheet(
      { provider: evalCap.provider, effort: 'low', record: () => {}, now: () => new Date(), profile: resolveProfile(PROFILE_SETTINGS) },
      { entries: notes, subject: 'math', worksheetId: 's1', items: SHEET_ITEMS },
    );
    expect(out.explanations).toEqual(res.json().items);
    expect(evalCap.requests).toEqual(routeCap.requests);
  });
});
