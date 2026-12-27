// C7: a focused or skipped test silently shrinks the suite, so the gate would pass on less than it claims.
import { chain, descend, parseSource, prop, type N } from '../guards/ast';
import { isTest, matchLines, type Check, type Finding, type SourceFile } from './types';

const isJourney = (path: string) => /\.spec\.tsx?$/.test(path);

// Any chain such as it.skip.each, describe.concurrent.only, it.skipIf(…), test.todo, Playwright's test.fixme and test.fail
// (P2 review #2); xit; and ctx.skip() inside a test.
const FOCUS = /\b(it|test|describe|suite|bench)(\.\w+)*\.(only|skip|skipIf|runIf|todo|fixme|fail|fails)\b|\bx(it|test|describe)\(|\b(ctx|context)\.skip\(/;
const TEST_ROOTS = new Set(['it', 'test', 'describe', 'suite', 'bench']);
const OPTION_FLAGS = ['only', 'skip', 'todo', 'fails'];
const MESSAGE = 'remove the focus or skip; a test that cannot pass yet is a failing test or a task in tasks/, not a skipped one';

const flagLines = (node: N): number[] => {
  if (node.type !== 'CallExpression' || !TEST_ROOTS.has(chain(node.callee)[0] ?? '')) return [];
  return node.arguments.slice(1).flatMap((arg: N) => arg.type !== 'ObjectExpression' ? [] :
    OPTION_FLAGS.flatMap(key => {
      const setting = prop(arg, key);
      const disabled = setting?.value?.type === 'BooleanLiteral' && setting.value.value === false;
      return setting && !disabled ? [setting.loc.start.line] : [];
    }));
};

const optionFindings = (file: SourceFile): Finding[] => {
  try {
    return descend(parseSource(file).program).flatMap(flagLines)
      .map(line => ({ check: 'C7', path: file.path, line, message: MESSAGE }));
  } catch { return []; }
};

export const focusCheck: Check = {
  id: 'C7', guards: ['R19.1'],
  title: 'No .only / .skip / .skipIf / .runIf / .todo / .fixme / .fail / xit or focus/skip options in tests and journeys',
  run: (files) => files.filter((f) => isTest(f.path) || isJourney(f.path))
    .flatMap((f) => [...matchLines('C7', f, FOCUS, MESSAGE), ...optionFindings(f)]),
};
