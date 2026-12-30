// T128 (READ): photo reading never gets notes and makes no note-pick call.
import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { readLesson, readPrompt } from '../brain/reading';
import type { BrainProvider } from '../brain/types';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { done } from './learning-support';
import { ALL, MATH_CN } from './reading-notes-fixtures';

const pickJson = (id: number | null) => JSON.stringify({ items: [{ i: 0, notes: id ? [id] : [] }] });

const open = async (practice: BrainProvider | null, gradingReplies: string[]) => {
  const db = openDb(':memory:');
  const grading = fakeProvider(gradingReplies, 'qwen3.8-flash');
  const app = await buildServer({
    db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }),
    brainFor: (slot) => (slot === 'grading' ? { provider: grading, effort: 'off' } : practice ? { provider: practice, effort: 'low' } : { missing: 'DEEPSEEK_API_KEY' }),
  });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  for (const k of ALL) await post('/api/knowledge', k);
  return { db, app, grading, post };
};

describe('reading photo notes', () => {
  it('READ: /api/read sends no notes and makes no note-pick call', { meta: { guards: ['R330.12'] } }, async () => {
    const practice = fakeProvider([pickJson(1)]);
    const ctx = await open(practice, [JSON.stringify(MATH_CN)]);
    try {
      expect((await ctx.post('/api/read', { image: 'photo', focus: '凑十法' })).statusCode).toBe(200);
      expect(practice.calls).toHaveLength(0);
      for (const k of ALL) expect(ctx.grading.calls[0].prompt).not.toContain(k.note);
    } finally { await done(ctx.app, ctx.db); }
  });

  it('READ: readPrompt and readLesson accept no notes parameter', { meta: { guards: ['R330.13'] } }, async () => {
    expect([readPrompt.length, readLesson.length]).toEqual([1, 3]);
    expect(readPrompt('第 1 题', true)).toContain('"figure"');
  });
});
