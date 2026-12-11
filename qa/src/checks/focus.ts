// C7: a focused or skipped test silently shrinks the suite, so the gate would pass on less than it claims.
import { isTest, matchLines, type Check } from './types';

const FOCUS = /\b(it|test|describe)\.(only|skip)\(|\bx(it|describe)\(/;

export const focusCheck: Check = {
  id: 'C7',
  title: 'No .only / .skip / xit / xdescribe in tests',
  run: (files) => files.filter((f) => isTest(f.path)).flatMap((f) => matchLines('C7', f, FOCUS,
    'remove the focus or skip; a test that cannot pass yet is a failing test or a task in tasks/, not a skipped one')),
};
