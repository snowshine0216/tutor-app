import { expect, it } from 'vitest';
import { expressionFailures, matchFailures, optionFailures, worksheetCases } from './worksheet';

it('flags the screenshot verdict, missing matching rows and reordered right-side choices', { meta: { guards: ['R40.2'] } }, () => {
  const items = worksheetCases['verdict.png'].map(student_answer => ({
    question: '表示14', student_answer, correct_answer: '14', is_correct: false, verified: true,
  }));
  expect(expressionFailures(items)).toContain('7+7');
  expect(matchFailures(items)).toHaveLength(8);
  expect(optionFailures(worksheetCases['matching.jpg'].toSorted())).not.toHaveLength(0);
  expect(optionFailures(worksheetCases['matching.jpg'])).toEqual([]);
});
