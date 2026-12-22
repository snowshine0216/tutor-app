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
import { BASE_PREFIX } from './limits-provenance';
import type { BaseSnapshot, Check, Finding, SourceFile } from './types';

const BASE: readonly Check[] = [envCheck, webSecretsCheck, testDataDirCheck, pageCallCheck, coverageCheck, focusCheck, commentCheck, limitsCheck];
export const CHECKS: readonly Check[] = [...BASE, correctionsCheck([...BASE.map((c) => c.id), 'C5'])];

// An exception sits on the offending line or the line above, names the check, and gives a reason.
const allowMarker = (id: string) => new RegExp(`qa-allow\\(${id}\\):\\s*\\S`);

const isAllowed = (files: ReadonlyMap<string, string>, x: Finding) => {
  if (x.integrity || (x.check === 'C10' && FIXTURE_HOLDER.test(x.path))) return false;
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

// The checks' own tests hold the other checks' violations as fixtures. C7 still scans them (a focused test there
// would shrink the suite too), and C5 reads them to resolve ledger test refs.
const FIXTURE_HOLDER = /^qa\/src\/checks\/.*\.test\.ts$/;
const SCANS_FIXTURES = new Set(['C7', 'C5', 'C10']);
// C10 reports reserved paths. Other checks ignore them.
const scopeFor = (c: Check, files: readonly SourceFile[]) => {
  const own = c.id === 'C10' ? files : files.filter((f) => !f.path.startsWith(BASE_PREFIX));
  return SCANS_FIXTURES.has(c.id) ? own : own.filter((f) => !FIXTURE_HOLDER.test(f.path));
};

export const runChecks = (checks: readonly Check[], files: readonly SourceFile[], base?: BaseSnapshot): Finding[] => {
  const byPath = new Map(files.map((f) => [f.path, f.text] as const));
  return checks.flatMap((c) => c.run(scopeFor(c, files), c.id === 'C10' ? base : undefined)).filter((x) => !isAllowed(byPath, x));
};

export const formatFinding = (x: Finding): string => `${x.check} ${x.path}:${x.line}  ${x.message}`;
