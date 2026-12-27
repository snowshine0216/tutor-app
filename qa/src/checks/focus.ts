// C7: a focused or skipped test silently shrinks the suite, so the gate would pass on less than it claims.
import { chain, descend, keyName, parseSource, unwrap, type N } from '../guards/ast';
import { testModeLines } from './test-modes';
import { isTest, matchLines, type Check, type Finding, type SourceFile } from './types';

const isJourney = (path: string) => /\.spec\.tsx?$/.test(path);

// Any chain such as it.skip.each, describe.concurrent.only, it.skipIf(…), test.todo, Playwright's test.fixme and test.fail
// (P2 review #2); xit; and ctx.skip() inside a test.
const FOCUS = /\b(it|test|describe|suite|bench)(\.\w+)*\.(only|skip|skipIf|runIf|todo|fixme|fail|fails)\b|\bx(it|test|describe)\(|\b(ctx|context)\.skip\(/;
const TEST_ROOTS = new Set(['it', 'test', 'describe', 'suite', 'bench']);
const OPTION_FLAGS = ['only', 'skip', 'todo', 'fails'];
const MESSAGE = 'remove the focus or skip; a test that cannot pass yet is a failing test or a task in tasks/, not a skipped one';

const optionEntryLines = (entry: N): number[] => {
  if (entry.type === 'SpreadElement') return forbiddenOptionLines(entry.argument);
  const key = keyName(entry);
  if (!key || !OPTION_FLAGS.includes(key)) return [];
  const value = entry.value ? unwrap(entry.value) : undefined;
  return value?.type === 'BooleanLiteral' && value.value === false ? [] : [entry.loc.start.line];
};

const forbiddenOptionLines = (expr: N): number[] => {
  const node = unwrap(expr);
  return node.type === 'ObjectExpression' ? node.properties.flatMap(optionEntryLines) : [];
};

const flagLines = (node: N): number[] => {
  if (node.type !== 'CallExpression' || !TEST_ROOTS.has(chain(node.callee)[0] ?? '')) return [];
  return node.arguments.slice(1).flatMap(forbiddenOptionLines);
};

const optionFindings = (file: SourceFile): Finding[] => {
  try {
    const { program } = parseSource(file);
    const lines = new Set([...descend(program).flatMap(flagLines), ...testModeLines(program)]);
    return [...lines].map(line => ({ check: 'C7', path: file.path, line, message: MESSAGE }));
  } catch { return []; }
};

export const focusCheck: Check = {
  id: 'C7', guards: ['R19.1'],
  title: 'No .only / .skip / .skipIf / .runIf / .todo / .fixme / .fail / xit or focus/skip options in tests and journeys',
  run: (files) => files.filter((f) => isTest(f.path) || isJourney(f.path))
    .flatMap((f) => {
      const plain = matchLines('C7', f, FOCUS, MESSAGE);
      return [...plain, ...optionFindings(f).filter(({ line }) => !plain.some((p) => p.line === line))];
    }),
};
