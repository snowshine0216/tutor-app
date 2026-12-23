// C7: a focused or skipped test silently shrinks the suite, so the gate would pass on less than it claims.
import { isTest, matchLines, type Check } from './types';

const isJourney = (path: string) => /\.spec\.tsx?$/.test(path);

// Any chain such as it.skip.each, describe.concurrent.only, it.skipIf(…), test.todo, Playwright's test.fixme and test.fail
// (P2 review #2); xit; and ctx.skip() inside a test.
const FOCUS = /\b(it|test|describe|suite|bench)(\.\w+)*\.(only|skip|skipIf|runIf|todo|fixme|fail|fails)\b|\bx(it|test|describe)\(|\b(ctx|context)\.skip\(/;

export const focusCheck: Check = {
  id: 'C7', guards: ['R19.1'],
  title: 'No .only / .skip / .skipIf / .runIf / .todo / .fixme / .fail / xit in tests and journeys',
  run: (files) => files.filter((f) => isTest(f.path) || isJourney(f.path)).flatMap((f) => matchLines('C7', f, FOCUS,
    'remove the focus or skip; a test that cannot pass yet is a failing test or a task in tasks/, not a skipped one')),
};
