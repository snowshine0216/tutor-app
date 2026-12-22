// Ties the rows of a real run to the `it` / `test` call that registered them, by the location vitest reports.
import type { SourceFile } from '../checks/types';
import { chain, parseSource, type N, type Source } from './ast';
import { testCalls, titleOf, type TestCall } from './extract-tests';

/** `line` and `column` are 1-based, as `vitest --includeTaskLocation` reports them. */
export type LocatedRow = { file: string; name: string; line: number; column: number };
/** One test declaration and every name the run registered through it. */
export type Declaration = {
  id: string; path: string; call: N; source: Source; names: string[];
  /** The title is not one plain string, or the run's names are not the source's describe path and title. */
  needsCases: boolean;
};

const parameterized = (call: N) => chain(call.callee).some((n) => n === 'each' || n === 'for');

const needsCases = ({ call, suites }: TestCall, source: Source, names: readonly string[]): boolean => {
  const title = titleOf(call, source);
  const plain = [...suites.map((s) => s.text), title.text].join(' ');
  return title.dynamic || parameterized(call) || suites.some((s) => s.dynamic) || names.some((n) => n !== plain);
};

// The location is the start of a plain call, and the second `(` of `it.each(rows)(...)`.
const holds = (call: N, at: number) => call.callee.start <= at && at <= (call.arguments[0]?.start ?? call.end);

const inFile = (file: SourceFile, rows: readonly LocatedRow[]): Declaration[] => {
  const source = parseSource(file);
  const starts = [0, ...[...file.text.matchAll(/\n/g)].map((m) => m.index + 1)];
  const offsets = rows.map((r) => ({ name: r.name, at: starts[r.line - 1] + r.column - 1 }));
  return testCalls(source.program, source).flatMap((test) => {
    const names = offsets.filter((o) => holds(test.call, o.at)).map((o) => o.name);
    if (!names.length) return [];
    const id = `${file.path}:${test.call.start}`;
    return [{ id, path: file.path, call: test.call, source, names, needsCases: needsCases(test, source, names) }];
  });
};

export const declarationsIn = (files: readonly SourceFile[], run: readonly LocatedRow[], wanted: ReadonlySet<string>): Declaration[] =>
  files.filter((f) => wanted.has(f.path)).flatMap((f) => inFile(f, run.filter((r) => r.file === f.path)));
