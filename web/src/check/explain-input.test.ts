import { expect, it } from 'vitest';
import { explainInput } from './view';

it('F08: sends the item’s skill with an explanation request, which finds her notes', () => {
  const item = { question: '8+5', student_answer: '12', correct_answer: '13', skill: '进位加法' } as Parameters<typeof explainInput>[0];
  expect(explainInput(item)).toMatchObject({ skill: '进位加法' });
});

it('sends her printed choices when the question has them, so the right note is chosen (F08)', { meta: { guards: ['R237.2'] } }, () => {
  const item = { question: 'This is ___ orange.', student_answer: 'a', correct_answer: 'an' } as Parameters<typeof explainInput>[0];
  expect(explainInput({ ...item, options: ['a', 'an'] })).toMatchObject({ options: ['a', 'an'] });
  expect(explainInput({ ...item, options: [] })).not.toHaveProperty('options');
});
