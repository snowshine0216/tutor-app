import { expect, it } from 'vitest';
import { homeworkAttempts } from './problems';
import type { GradedItem } from './types';

const item = (student_answer: string, more: Partial<GradedItem> = {}): GradedItem => ({
  question: 'blocks — match the word to its meaning', student_answer,
  correct_answer: 'h', is_correct: false, check: { kind: 'none' }, ...more,
});
const attempts = (items: GradedItem[]) => homeworkAttempts({ worksheetId: 'help-photo', subject: 'english', title: 'Matching', items });

it('an unanswered photo question is available for explanation without becoming an attempt', () => {
  expect(attempts([item(''), item('   ')])).toEqual([]);
});
it('questions asked as text are not homework answers, while an actual question-shaped answer is preserved', () => {
  expect(attempts([item('blocks 是什么意思？'), item('how do I match this?')])).toEqual([]);
  expect(attempts([item('How are you?', { correct_answer: 'How are you?', is_correct: true })])).toHaveLength(1);
});
it('a submitted wrong answer is still saved alongside an unanswered question', () => {
  expect(attempts([item(''), item('a')])).toEqual([expect.objectContaining({ student: 'a', right: false })]);
});
it('an incomplete multi-step problem keeps its actual submitted answer', () => {
  expect(attempts([item('8-3=5', { n: 1, part: '算式' }), item('', { n: 1, part: '答' })])).toHaveLength(1);
});
it('help written into one step is excluded while another submitted step is retained', () => {
  const rows = attempts([item('8-3=5', { n: 1, part: '算式' }), item('这题怎么做？', { n: 1, part: '答' })]);
  expect(rows).toHaveLength(1);
  expect(rows[0].student).not.toContain('怎么做');
});
it('retains a whitespace-only second step as unanswered in an otherwise answered problem', () => {
  const rows = attempts([item('5', { n: 1, part: '算式', is_correct: true }), item('   ', { n: 1, part: '答' })]);
  expect(rows[0].student).toContain('空着');
});
