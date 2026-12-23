// Layout of the migration: a `cases` list on a line longer than 160 columns is written over several lines, unless that
// would break a code limit (C10) in the file. A list already on several lines is left alone.
import { measureFile } from '../checks/limits-measure';
import { keyOf } from '../checks/limits-provenance';
import type { SourceFile } from '../checks/types';
import { parseSource, type N, type Source } from './ast';
import { caseLists } from './case-lists';
import { applyEdits, type Edit } from './migrate-edit';

const LONG = 160;
const WIDTH = 120;

const pack = (indent: string) => (lines: readonly string[], item: string): string[] => {
  const last = lines.at(-1);
  const longer = `${last} ${item},`;
  return last !== undefined && longer.length <= WIDTH ? [...lines.slice(0, -1), longer] : [...lines, `${indent}${item},`];
};

const wrapped = (text: string, source: Source, list: N): Edit[] => {
  const from = text.lastIndexOf('\n', list.start) + 1;
  const line = text.slice(from).split('\n', 1)[0];
  if (source.raw(list).includes('\n') || line.length <= LONG) return [];
  const indent = line.match(/^\s*/)![0];
  const lines = list.elements.map((e: N) => source.raw(e)).reduce(pack(`${indent}  `), []);
  return [{ start: list.start, end: list.end, text: `[\n${lines.join('\n')}\n${indent}]` }];
};

const withinLimits = (path: string, before: string, after: string): boolean => {
  const was = new Map(measureFile(path, before).map((m) => [keyOf(m), m.value]));
  return measureFile(path, after).every((m) => m.value <= (was.get(keyOf(m)) ?? 0));
};

export const wrapCases = (file: SourceFile): string => {
  if (!file.text.includes('cases')) return file.text;
  const source = parseSource(file);
  const after = applyEdits(file.text, caseLists(source).flatMap((list) => wrapped(file.text, source, list)));
  return withinLimits(file.path, file.text, after) ? after : file.text;
};
