import { expect, it } from 'vitest';
import { fakeProvider } from '../brain/fake';
import { gradePhoto } from '../brain/grade';
import { readLesson } from '../brain/reading';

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

it('sets answerTokens to 16384 on photo reading only, leaving grade unset', { meta: { guards: ['R407.3'] } }, async () => {
  const image = { mime: 'image/png', base64: 'synthetic' };
  const readProvider = fakeProvider([JSON.stringify(twentyFour)]);
  const deps = (provider: ReturnType<typeof fakeProvider>) => ({ provider, effort: 'low' as const, record: () => {}, now: () => new Date() });
  await readLesson(deps(readProvider), image, '');
  expect(readProvider.calls[0]?.answerTokens).toBe(16384);

  const gradeProvider = fakeProvider([JSON.stringify({ subject: 'math', title: '口算', items: [{ n: 1, question: '1+1=', student_answer: '2', read_confidence: 0.9, correct_answer: '2', is_correct: true, check: { kind: 'arith', expr: '1+1' }, skill: '5以内的加减法', error_type: 'none' }] })]);
  await gradePhoto(deps(gradeProvider), { image, subject: 'auto' });
  expect(gradeProvider.calls[0]).not.toHaveProperty('answerTokens');
});
