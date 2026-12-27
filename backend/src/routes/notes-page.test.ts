import { describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';

const points = [
  { text: 'Key Points 1: Hello\nSay hello to greet a friend.', explain: '用来和朋友打招呼。' },
  { text: 'Key Points 2: Goodbye\nSay goodbye when leaving.', explain: '离开时说再见。' },
];

const setup = (provider: ReturnType<typeof fakeProvider>) => {
  const db = openDb(':memory:');
  const app = buildServer({ config: testConfig({ TUTOR_FOLLOWUP_ENABLED: '1' }), db, brainFor: () => ({ provider, effort: 'low' }), pickBrain: () => ({ missing: 'X' }) });
  return { db, app };
};

describe('notes-only HTTP routes', () => {
  it('POST /api/read returns a notes-only lesson in one call, and /api/read/ask and /api/read/review return non-500 responses', { meta: { guards: ['R358.12'] } }, async () => {
    const provider = fakeProvider([JSON.stringify({ visibleLabels: [], subject: 'english', points, questions: [] })]);
    const { db, app } = setup(provider);
    const server = await app;

    const readRes = await server.inject({ method: 'POST', url: '/api/read', payload: { image: 'NOTES_IMG', mime: 'image/png', focus: '' } });
    const lesson = readRes.json();
    expect(lesson).toMatchObject({ questions: [], points });
    expect(provider.calls).toHaveLength(1);

    const askRes = await server.inject({ method: 'POST', url: '/api/read/ask', payload: { id: lesson.id, question: '这一页怎么读？' } });
    expect([askRes.statusCode, askRes.json().reply]).toEqual([200, expect.stringMatching(/key points|知识点/i)]);

    const reviewRes = await server.inject({ method: 'POST', url: '/api/read/review', payload: { id: lesson.id, n: 1 } });
    expect(reviewRes.statusCode).toBe(422);
    expect(reviewRes.json()).toMatchObject({ code: 'no_questions' });

    expect(db.prepare('SELECT COUNT(*) AS c FROM attempts').get()).toEqual({ c: 0 });
  });

  it('POST /api/grade succeeds for a notes-only page and keeps 422 for empty pages or corrupt items', { meta: { guards: ['R358.13'] } }, async () => {
    const provider = fakeProvider([
      JSON.stringify({ subject: 'english', title: 'Study Notes', points, items: [] }),
      JSON.stringify({ subject: 'english', title: 'Empty', items: [] }),
      JSON.stringify({ subject: 'english', title: 'Corrupt', points, items: [{ n: 1, question: '' }] }),
    ]);
    const server = await setup(provider).app;

    const ok = await server.inject({ method: 'POST', url: '/api/grade', payload: { image: 'NOTES_1', mime: 'image/png' } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ subject: 'english', items: [], points });

    const empty = await server.inject({ method: 'POST', url: '/api/grade', payload: { image: 'NOTES_2', mime: 'image/png' } });
    expect(empty.statusCode).toBe(422);

    const corrupt = await server.inject({ method: 'POST', url: '/api/grade', payload: { image: 'NOTES_3', mime: 'image/png' } });
    expect(corrupt.statusCode).toBe(422);
  });
});
