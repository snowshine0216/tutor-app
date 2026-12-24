// Extract (spec section 3): from file text only, every guard declaration and every malformed one.
import { isCode, type SourceFile } from '../checks/types';
import { parseSource, type Source } from './ast';
import { checkGuards } from './extract-checks';
import { testGuards } from './extract-tests';
import { merge } from './found';
import { strayGuards } from './stray';
import { combine, extraction, type Extraction, type Guard, type Problem } from './types';

const parsed = (file: SourceFile): Source | undefined => {
  try { return parseSource(file); } catch { return undefined; }
};

// One parse per file object: C5, C8 and the comparison read the same files.
const read = new WeakMap<SourceFile, Extraction>();
const fromFile = (file: SourceFile): Extraction => {
  const known = read.get(file) ?? readFile(file);
  read.set(file, known);
  return known;
};

const readFile = (file: SourceFile): Extraction => {
  // A file that never says "guard" can hold no declaration.
  if (!isCode(file.path) || !file.text.includes('guard')) return extraction();
  const source = parsed(file);
  if (!source) return extraction([], [{ key: null, path: file.path, line: 1, message: 'cannot parse a file that mentions guards' }]);
  const read = merge([testGuards(source), checkGuards(source)]);
  return extraction(read.guards, [...read.problems, ...strayGuards(source, read.consumed)]);
};

const DUPLICATE_KEY = 'duplicate key, also declared at ';
export const isDuplicateKey = (problem: Problem) => problem.message.startsWith(DUPLICATE_KEY);

const duplicates = (guards: readonly Guard[]): Problem[] => {
  const first = new Map<string, Guard>([...guards].reverse().map((g) => [g.key, g]));
  return guards.filter((g) => first.get(g.key) !== g).map((g) => {
    const was = first.get(g.key)!;
    return { key: g.key, path: g.file, line: g.line, message: `${DUPLICATE_KEY}${was.file}:${was.line}` };
  });
};

export const extract = (files: readonly SourceFile[]): Extraction => {
  const all = combine(files.map(fromFile));
  return extraction(all.guards, [...all.problems, ...duplicates(all.guards)]);
};
