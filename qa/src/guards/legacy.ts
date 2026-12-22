// Legacy obligations (spec section 3): a base that still has the ledger and no guards owes its rows and bindings. An
// obligation is keyed by what it is, so a change entry's `from` names one membership or one check citation.
import { LEDGER_FILE, parseLedger } from '../checks/corrections';
import type { SourceFile } from '../checks/types';
import type { Binding } from '../correction-proof';
import type { Obligation } from './compare';
import { extract } from './extract';
import { wantedFrom, type Wanted } from './migrate-plan';
import { expectedNames } from './prove';
import type { Guard } from './types';

const BINDINGS_FILE = 'qa/correction-cases.json';

const paysFor = (w: Wanted) => (g: Guard): boolean => {
  if (g.correction !== w.correction) return false;
  if (w.kind === 'check') return g.kind === 'check' && g.title === w.check;
  return g.kind === 'test' && g.file === w.file && expectedNames(g).includes(w.name);
};

const obligation = (w: Wanted): Obligation => {
  const key = w.kind === 'check' ? `${w.correction} ${w.check}` : `${w.correction} ${w.file} :: ${w.name}`;
  const where = w.kind === 'check' ? 'is declared on the check' : 'declares it';
  return {
    key,
    judge: (candidate) => ({
      problems: [...candidate.values()].some(paysFor(w)) ? [] : [`${key}: no guard of ${w.correction} ${where}`], notes: [],
    }),
  };
};

// Fails closed: a base ledger that cannot be turned into obligations is itself an unpaid one.
const unreadable = (problem: string): Obligation => ({ key: problem, judge: () => ({ problems: [`base ${problem}`], notes: [] }) });

const bindingsIn = (text: string | undefined): Binding[] | undefined => {
  try {
    const read: unknown = JSON.parse(text ?? '');
    return Array.isArray(read) ? read as Binding[] : undefined;
  } catch { return undefined; }
};

/** `base` must hold every code file of the base tree, the ledger and its bindings. */
export const legacyObligations = (base: readonly SourceFile[]): Obligation[] => {
  const text = (path: string) => base.find((f) => f.path === path)?.text;
  const ledger = parseLedger(text(LEDGER_FILE) ?? '');
  if (!ledger.length || extract(base).guards.length) return [];
  const bindings = bindingsIn(text(BINDINGS_FILE));
  if (!bindings) return [unreadable(`${BINDINGS_FILE}: cannot read the bindings`)];
  const { wanted, problems } = wantedFrom(ledger, bindings);
  return [...wanted.map(obligation), ...problems.map(unreadable)];
};
