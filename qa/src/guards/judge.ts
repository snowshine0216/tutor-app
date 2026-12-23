// The base comparison of a candidate (spec section 3), shared by C5 and grade preparation.
import { isCode, type SourceFile } from '../checks/types';
import { changesText, compare, judgeObligations, type Comparison } from './compare';
import { extract } from './extract';
import { BINDINGS_FILE, LEDGER_FILE } from './ledger';
import { legacyObligations } from './legacy';
import type { Extraction } from './types';

export type Judged = Comparison & { candidate: Extraction };

const UNPROVEN = 'UNPROVEN: no reviewed base (git merge-base HEAD origin/main) is available, so removed guards cannot be found; fetch origin/main';

/** What the reviewed base tree must hold: every code file, and the ledger for a base that has no guards. */
export const isGuardInput = (path: string): boolean => isCode(path) || path === LEDGER_FILE || path === BINDINGS_FILE;

export const judgeCandidate = (base: readonly SourceFile[] | undefined, candidate: readonly SourceFile[]): Judged => {
  if (!base) return { problems: [UNPROVEN], notes: [], candidate: extract(candidate) };
  const owed = legacyObligations(base);
  if (!owed.length) return compare(base, candidate);
  const now = extract(candidate);
  const texts = { base: changesText(base), candidate: changesText(candidate) };
  return { ...judgeObligations(owed, now.guards, texts), candidate: now };
};
