// C7: a focused or skipped test silently shrinks the suite, so the gate would pass on less than it claims.
import { chain, descend, parseSource, type N } from '../guards/ast';
import { modeShapeLines, optionFlagLines } from './mode-shapes';
import { testModeLines } from './test-modes';
import { isTest, matchLines, type Check, type Finding, type SourceFile } from './types';

// A helper that takes in a test runner can register tests too.
const registers = (text: string) => /(?:\bfrom|\bimport\s*\()\s*['"](?:vitest|@playwright\/test)['"]/.test(text);
const isJourney = (path: string) => /\.spec\.tsx?$/.test(path);

// Any chain such as it.skip.each, describe.concurrent.only, it.skipIf(…), test.todo, Playwright's test.fixme and test.fail
// (P2 review #2); xit; and ctx.skip() inside a test.
const FOCUS = /\b(it|test|describe|suite|bench)(\.\w+)*\.(only|skip|skipIf|runIf|todo|fixme|fail|fails)\b|\bx(it|test|describe)\(|\b(ctx|context)\.skip\(/;
const TEST_ROOTS = new Set(['it', 'test', 'describe', 'suite', 'bench']);
const MESSAGE = 'remove the focus or skip; a test that cannot pass yet is a failing test or a task in tasks/, not a skipped one';

const flagLines = (node: N): number[] => {
  if (node.type !== 'CallExpression' || !TEST_ROOTS.has(chain(node.callee)[0] ?? '')) return [];
  return node.arguments.slice(1).flatMap(optionFlagLines);
};

const optionFindings = (file: SourceFile): Finding[] => {
  try {
    const { program } = parseSource(file);
    const lines = new Set([...descend(program).flatMap(flagLines), ...testModeLines(program), ...modeShapeLines(program)]);
    return [...lines].map(line => ({ check: 'C7', path: file.path, line, message: MESSAGE }));
  } catch { return []; }
};

export const focusCheck: Check = {
  id: 'C7', guards: ['R19.1'],
  title: 'No .only / .skip / .skipIf / .runIf / .todo / .fixme / .fail / xit or focus/skip options in tests and journeys',
  run: (files) => files.filter((f) => isTest(f.path) || isJourney(f.path) || registers(f.text))
    .flatMap((f) => {
      const plain = matchLines('C7', f, FOCUS, MESSAGE);
      return [...plain, ...optionFindings(f).filter(({ line }) => !plain.some((p) => p.line === line))];
    }),
};
