import { expect, it } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { gradePhoto } from '../brain/grade';
import { askLesson, readLesson } from '../brain/reading';
import { done, setup } from './learning-support';

const twentyFour = {
  subject: 'math',
  visibleLabels: Array.from({ length: 24 }, (_, i) => String(i + 1)),
  questions: Array.from({ length: 24 }, (_, i) => ({
    label: String(i + 1),
    kind: 'fill',
    sentence: `${i + 1} + 1 = □`,
    options: [],
    meaning: `算 ${i + 1} 加 1`,
    prompt: '等于几？',
    answer: String(i + 2),
    check: { kind: 'arith', expr: `${i + 1}+1` },
  })),
};

it('accepts a 24-question order in /api/read/ask and rejects more than 30', { meta: { guards: ['R407.1'] } }, async () => {
  const h = await setup([JSON.stringify(twentyFour), '{"reply":"先看这两个数，等于几？"}']);
  try {
    const read = (await h.post('/api/read', { image: 'synthetic-24' })).json();
    expect(read.questions).toHaveLength(24);
    const order24 = read.questions.map((q: { n: number }) => q.n);
    const ok = await h.post('/api/read/ask', { id: read.id, n: 24, question: '怎么做？', order: order24 });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().reply).toBeTruthy();

    const order31 = Array.from({ length: 31 }, (_, i) => i + 1);
    const tooMany = await h.post('/api/read/ask', { id: read.id, n: 1, question: '怎么做？', order: order31 });
    expect(tooMany.statusCode).toBe(400);
  } finally {
    await done(h.app, h.db);
  }
});

it('sets answerTokens to 16384 on photo reading only, leaving grade and follow-up unset', { meta: { guards: ['R407.3'] } }, async () => {
  const image = { mime: 'image/png', base64: 'synthetic' };
  const readProvider = fakeProvider([JSON.stringify(twentyFour)]);
  const deps = (provider: ReturnType<typeof fakeProvider>) => ({ provider, effort: 'low' as const, record: () => {}, now: () => new Date() });
  const lesson = await readLesson(deps(readProvider), image, '');
  expect(readProvider.calls[0]?.answerTokens).toBe(16384);

  const gradeProvider = fakeProvider([JSON.stringify({ subject: 'math', title: '口算', items: [{ n: 1, question: '1+1=', student_answer: '2', read_confidence: 0.9, correct_answer: '2', is_correct: true, check: { kind: 'arith', expr: '1+1' }, skill: '5以内的加减法', error_type: 'none' }] })]);
  await gradePhoto(deps(gradeProvider), { image, subject: 'auto' });
  expect(gradeProvider.calls[0]).not.toHaveProperty('answerTokens');

  const askProvider = fakeProvider(['{"reply":"What does this mean?"}']);
  await askLesson(deps(askProvider), { lesson, turns: [] }, '什么意思？', async () => '', 1);
  expect(askProvider.calls[0]?.answerTokens).toBeUndefined();
});
