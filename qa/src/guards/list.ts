// `npm run guards`: every key with the test or check it is declared on, and the next free correction number.
import type { Guard } from './types';

const numberOf = (correction: string) => Number(correction.slice(1));
const byKey = (a: Guard, b: Guard) => numberOf(a.correction) - numberOf(b.correction) || Number(a.key.split('.')[1]) - Number(b.key.split('.')[1]);

/** One line per key, in key order; `only` keeps one correction, e.g. R111. */
export const guardList = (guards: readonly Guard[], only?: string): string[] =>
  guards.filter((g) => only === undefined || g.correction === only).sort(byKey).map((g) => `${g.key} → ${g.file} :: ${g.title}`);

/** Above every correction that a guard or a row of the frozen ledger uses. */
export const nextCorrection = (guards: readonly Guard[], retired: readonly string[]): string =>
  `R${Math.max(0, ...[...guards.map((g) => g.correction), ...retired].map(numberOf)) + 1}`;
