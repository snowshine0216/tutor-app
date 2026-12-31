// Pure: find test files outside Playwright journeys that produced no row in tests.json.
import { isCode, testFile } from './checks/types';
import type { TestRow } from './evidence-types';

const JOURNEYS_PREFIX = 'qa/e2e/journeys/';

export const isVerifyFile = (path: string): boolean => isCode(path) || testFile(path);

export const missingTestFiles = (paths: readonly string[], rows: readonly Pick<TestRow, 'file'>[]): string[] => {
  const ran = new Set(rows.map((r) => r.file));
  return [...new Set(paths)]
    .filter((p) => testFile(p) && !p.startsWith(JOURNEYS_PREFIX) && !ran.has(p))
    .sort();
};

export const missingTestFileProblems = (paths: readonly string[], rows: readonly Pick<TestRow, 'file'>[]): string[] =>
  missingTestFiles(paths, rows).map((p) => `test file has no result: ${p}`);
