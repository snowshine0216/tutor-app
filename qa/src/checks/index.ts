// The repo checks run by `npm run verify:checks`, and the inline exception rule shared by all of them.
import { parse } from '@babel/parser';
import { envCheck } from './env';
import { webSecretsCheck } from './secrets';
import { testDataDirCheck } from './datadir';
import { focusCheck } from './focus';
import { pageCallCheck } from './pages';
import { commentCheck } from './comments';
import { correctionsCheck } from './corrections';
import { coverageCheck } from './coverage';
import { limitsCheck } from './limits';
import { clockCheck } from './clock';
import { BASE_PREFIX } from './limits-provenance';
import { isFixtureHolder, type BaseSnapshot, type Check, type Finding, type SourceFile } from './types';

const BASE: readonly Check[] = [envCheck, webSecretsCheck, testDataDirCheck, pageCallCheck, coverageCheck, focusCheck, commentCheck, limitsCheck, clockCheck];
export const CHECKS: readonly Check[] = [...BASE, correctionsCheck([...BASE.map((c) => c.id), 'C5'])];

// An exception sits on the offending line or the line above, names the check, and gives a reason.
const allowMarker = (id: string) => new RegExp(`qa-allow\\(${id}\\):\\s*\\S`);

const isAllowed = (files: ReadonlyMap<string, string>, x: Finding) => {
  if (x.integrity || (x.check === 'C10' && isFixtureHolder(x.path))) return false;
  const text = files.get(x.path) ?? '';
  const marker = allowMarker(x.check);
  if (!marker.test(text)) return false;
  const near = (line: number) => line === x.line || line === x.line - 1;
  if (!/\.[cm]?[jt]sx?$/.test(x.path)) return text.split('\n').some((l, i) => near(i + 1) && marker.test(l));
  try {
    const plugins = x.path.endsWith('x') ? ['typescript', 'jsx'] as const : ['typescript'] as const;
    const ast = parse(text, { sourceType: 'module', plugins: [...plugins] });
    return ast.comments?.some(c => c.value.split('\n').some((l, i) => near(c.loc!.start.line + i) && marker.test(l)));
  } catch {
    return false;
  }
};

// C7 still scans the checks' own tests (a focused test there would shrink the suite too); C5 and C8 read the guards
// declared in them.
const SCANS_FIXTURES = new Set(['C7', 'C5', 'C8', 'C10']);
const READS_BASE = new Set(['C5', 'C10']);
// C10 reports reserved paths. Other checks ignore them.
const scopeFor = (c: Check, files: readonly SourceFile[]) => {
  const own = c.id === 'C10' ? files : files.filter((f) => !f.path.startsWith(BASE_PREFIX));
  return SCANS_FIXTURES.has(c.id) ? own : own.filter((f) => !isFixtureHolder(f.path));
};

export type Ran = { id: string; findings: Finding[] };

/** Each check's own run, so one check's result is never read from another's (spec section 3, Prove). */
export const runEach = (checks: readonly Check[], files: readonly SourceFile[], base?: BaseSnapshot, note?: (id: string, text: string) => void): Ran[] => {
  const byPath = new Map(files.map((f) => [f.path, f.text] as const));
  return checks.map((c) => ({
    id: c.id,
    findings: c.run(scopeFor(c, files), READS_BASE.has(c.id) ? base : undefined, (text) => note?.(c.id, text))
      .filter((x) => !isAllowed(byPath, x)),
  }));
};

export const runChecks = (checks: readonly Check[], files: readonly SourceFile[], base?: BaseSnapshot): Finding[] =>
  runEach(checks, files, base).flatMap((r) => r.findings);

export const formatFinding = (x: Finding): string => `${x.check} ${x.path}:${x.line}  ${x.message}`;
