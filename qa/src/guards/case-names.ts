// A case name is the title of a test that runs, not code. Checks that scan lines for a hazard read the file with those
// string literals blanked; lines keep their numbers and all other text stays.
import type { SourceFile } from '../checks/types';
import { parseSource, type N, type Source } from './ast';
import { caseLists } from './case-lists';

const parsed = (file: SourceFile): Source | undefined => {
  try { return parseSource(file); } catch { return undefined; }
};

const blank = (text: string, { start, end }: N): string =>
  text.slice(0, start) + text.slice(start, end).replace(/[^\n]/g, ' ') + text.slice(end);

/** A file that cannot be parsed comes back as it is. */
export const blankCaseNames = (file: SourceFile): SourceFile => {
  const source = file.text.includes('cases') ? parsed(file) : undefined;
  if (!source) return file;
  const names = caseLists(source).flatMap((list) => list.elements.filter((e: N | null) => e?.type === 'StringLiteral'));
  return { path: file.path, text: names.reduce(blank, file.text) };
};
