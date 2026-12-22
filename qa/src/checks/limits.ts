// C10: the hard code limits (modules < 200 lines, functions < 20 lines, nesting <= 3) hold for new code. Violations that
// already existed on origin/main are listed in qa/code-limits.txt as `path :: symbol :: kind :: measured value`. A violation
// missing from the baseline, or measured larger than its entry, is a finding. Entries that are now fixed or smaller are
// reported by `fixedEntries` (not a failure) so they can be removed. Never add a violation this branch introduced to the
// baseline: regenerate it from origin/main with `npm run limits:baseline` (docs/qa/verification.md). The baseline is itself
// checked against the reviewed base (limits-provenance.ts): only the smaller of the entry and base measure is allowed.
// Test files: describe/suite bodies are containers with up to 20 own lines; it/test callbacks and hooks are functions.
import { LIMIT, measureFile, type Measure } from './limits-measure';
import { BASE_PREFIX, keyOf, reviewedBaseline } from './limits-provenance';
import type { BaseSnapshot, Check, Finding, SourceFile } from './types';

export const BASELINE_PATH = 'qa/code-limits.txt';
const SCOPE = /^(shared|backend|web|qa)\/.+\.tsx?$/;
const EXCLUDED = /(^|\/)(node_modules|dist|\.stryker-tmp|generated)\/|\.d\.ts$|\.gen\.tsx?$/;

type Entry = { key: string; value: number };

export const inScope = (path: string) => SCOPE.test(path) && !EXCLUDED.test(path);
export const formatEntry = (m: Pick<Measure, 'path' | 'symbol' | 'kind' | 'value'>) => `${m.path} :: ${m.symbol} :: ${m.kind} :: ${m.value}`;

export const measureAll = (files: readonly SourceFile[]): Measure[] => files.filter((f) => inScope(f.path)).flatMap((f) => measureFile(f.path, f.text));

const parseLine = (line: string): Entry | undefined => {
  const parts = line.split(' :: ');
  const value = Number(parts[parts.length - 1]);
  return parts.length >= 4 && Number.isInteger(value) ? { key: parts.slice(0, -1).join(' :: '), value } : undefined;
};

const baselineLines = (files: readonly SourceFile[]) =>
  (files.find((f) => f.path === BASELINE_PATH)?.text ?? '').split('\n').filter((l) => l.trim() && !l.startsWith('#'));

const baselineMap = (files: readonly SourceFile[]): Map<string, number> =>
  new Map(baselineLines(files).flatMap((l) => { const e = parseLine(l); return e ? [[e.key, e.value] as const] : []; }));

const finding = (m: Measure, message: string): Finding => ({ check: 'C10', path: m.path, line: m.line, message });
const limitText = (m: Measure) => m.ownLines ? `function-lines ${m.value} own lines (limit 20)` : `${m.kind} ${m.value} (limit ${LIMIT[m.kind] - 1})`;

const judge = (base: ReadonlyMap<string, number>) => (m: Measure): Finding[] => {
  const was = base.get(keyOf(m));
  if (was === undefined) return [finding(m, `${m.symbol}: ${limitText(m)} exceeds the code limits; split it (new code is not baselined)`)];
  return m.value > was ? [finding(m, `${m.symbol}: ${limitText(m)} grew past its baseline of ${was}; split it`)] : [];
};

const run = (files: readonly SourceFile[], snapshot?: BaseSnapshot): Finding[] => {
  const base = baselineMap(files);
  const malformed = baselineLines(files).filter((l) => !parseLine(l)).map((l): Finding => ({ integrity: true, check: 'C10', path: BASELINE_PATH, line: 1, message: `malformed baseline entry "${l}": use path :: symbol :: kind :: value` }));
  const { allowed, findings } = reviewedBaseline(base, snapshot);
  const reserved = files.filter(f => f.path.startsWith(BASE_PREFIX)).map(({ path }): Finding =>
    ({ integrity: true, check: 'C10', path, line: 1, message: 'reserved base path' }));
  return [...reserved, ...malformed, ...findings, ...measureAll(files).flatMap(judge(allowed))];
};

// Repo paths the baseline names: the I/O edge reads their base copies (limits-base-git.ts).
export const baselinePaths = (files: readonly SourceFile[]): string[] => [...new Set([...baselineMap(files).keys()].map((k) => k.split(' :: ')[0]))];

// Baseline entries that no longer need to be there: the violation is gone, or smaller than recorded.
export const fixedEntries = (files: readonly SourceFile[]): string[] => {
  const now = new Map(measureAll(files).map((m) => [keyOf(m), m.value] as const));
  return [...baselineMap(files)].flatMap(([key, was]) => {
    const value = now.get(key);
    return value === undefined ? [`${key} :: ${was} is fixed: remove it from ${BASELINE_PATH}`] : value < was ? [`${key} :: ${was} is now ${value}: lower it in ${BASELINE_PATH}`] : [];
  });
};

export const limitsCheck: Check = { id: 'C10', title: 'Modules < 200 lines, functions < 20 lines, nesting <= 3; old violations are baselined', run };
