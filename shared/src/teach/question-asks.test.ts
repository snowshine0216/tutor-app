import { expect, it } from 'vitest';
import { ENGLISH_AND_STEP_QUESTIONS } from './__fixtures__/questions-en-fixture';
import { JUDGED_FORM_QUESTIONS } from './__fixtures__/questions-forms-fixture';
import { MORE_QUESTIONS } from './__fixtures__/questions-more-fixture';
import { ENGLISH_UNIT_QUESTIONS } from './__fixtures__/questions-units-en-fixture';
import { CHINESE_UNIT_QUESTIONS } from './__fixtures__/questions-units-zh-fixture';
import { CHINESE_QUESTIONS } from './__fixtures__/questions-zh-fixture';
import { wordOperationFits } from './question-operation';
import { spokenNumbers } from './spoken-numbers';

type Rows = typeof MORE_QUESTIONS;
const refused = (rows: Rows) => rows.filter(([right, question]) => !wordOperationFits(question, right));
const judged = (rows: Rows) => rows.filter(([right, question]) => {
  const [a = 0, b = 0] = spokenNumbers(question.replace(/凑十法|破十法/g, ''));
  return [a + b, Math.abs(a - b)].some((value) => value !== right && !wordOperationFits(question, value));
});

it('PLAN: the right value of 200 more everyday questions and tutor steps is never refused', { meta: { guards: ['R367.178'] } }, () => {
  expect([CHINESE_QUESTIONS.length, ENGLISH_AND_STEP_QUESTIONS.length]).toEqual([100, 100]);
  expect(refused([...CHINESE_QUESTIONS, ...ENGLISH_AND_STEP_QUESTIONS])).toEqual([]);
});

it('PLAN: groups, queues, comparisons and stated totals never mislead the reader of the question', { meta: { guards: ['R367.179'] } }, () => {
  expect(MORE_QUESTIONS.length).toBeGreaterThan(70);
  expect(refused(MORE_QUESTIONS)).toEqual([]);
});

it('PLAN: the sure forms are still judged', { meta: { guards: ['R367.180'] } }, () => {
  expect(judged([...CHINESE_QUESTIONS, ...ENGLISH_AND_STEP_QUESTIONS, ...MORE_QUESTIONS]).length).toBeGreaterThanOrEqual(60);
});

it('PLAN: a story that asks for a total of groups, money, days or a part is never judged by its two numbers', { meta: { guards: ['R367.181'] } }, () => {
  expect([CHINESE_UNIT_QUESTIONS.length, ENGLISH_UNIT_QUESTIONS.length]).toEqual([110, 90]);
  expect(refused([...CHINESE_UNIT_QUESTIONS, ...ENGLISH_UNIT_QUESTIONS])).toEqual([]);
});

it('PLAN: the judged forms choose the right operation, and counting without a given start is left open', { meta: { guards: ['R367.182'] } }, () => {
  expect(JUDGED_FORM_QUESTIONS.length).toBe(150);
  expect(refused(JUDGED_FORM_QUESTIONS)).toEqual([]);
  expect(judged(JUDGED_FORM_QUESTIONS).length).toBeGreaterThanOrEqual(130);
});
