// C7: a focused or skipped test silently shrinks the suite, so the gate would pass on less than it claims.
import { isTest, matchLines, type Check } from './types';

// Any chain such as it.skip.each, describe.concurrent.only, it.skipIf(…), test.todo; xit; and ctx.skip() inside a test.
const FOCUS = /\b(it|test|describe|suite|bench)(\.\w+)*\.(only|skip|skipIf|runIf|todo)\b|\bx(it|test|describe)\(|\b(ctx|context)\.skip\(/;

export const focusCheck: Check = {
  id: 'C7',
  title: 'No .only / .skip / .skipIf / .runIf / .todo / xit in tests',
  run: (files) => files.filter((f) => isTest(f.path)).flatMap((f) => matchLines('C7', f, FOCUS,
    'remove the focus or skip; a test that cannot pass yet is a failing test or a task in tasks/, not a skipped one')),
};
