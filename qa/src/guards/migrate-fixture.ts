// A small ledger, its bindings, the test and check files they cite and the run that located each case. The test
// sources live in strings, so this file declares no guard itself.
import type { SourceFile } from '../checks/types';
import { parseLedger } from './ledger';
import type { Input, LocatedRow } from './migrate';

export const A = 'qa/src/a.test.ts';
export const CHECK = 'qa/src/checks/a.ts';

export const A_TEXT = [
  "describe('outer', () => {",
  "  it('plain', () => { expect(1).toBe(1); }); // kept   as  is",
  "  it('slow', async () => { expect(1).toBe(1); }, 30_000);",
  "  it('retried', { retry: 2 }, () => { expect(1).toBe(1); });",
  "  it.each([",
  "    ['x'], ['y'],",
  "  ])('row %s', (v) => { expect(v).toBe(v); });",
  "  it('helped', check);",
  "});",
  "function check() { expect(1).toBe(1); }",
].join('\n');
export const CHECK_TEXT = "export const aCheck: Check = { id: 'C7', title: 'a', run: (files) => find(files) };\n";

const row = (name: string, line: number, column: number): LocatedRow => ({ file: A, name: `outer ${name}`, line, column });
export const RUN: LocatedRow[] = [
  row('plain', 2, 3), row('slow', 3, 3), row('retried', 4, 3), row('row x', 7, 5), row('row y', 7, 5), row('helped', 8, 3),
];

export const ref = (name: string, file = A) => `test: ${file} :: ${name}`;
export const ledgerText = (...rows: [string, ...string[]][]) =>
  rows.map(([id, ...enforcers]) => `| ${id} | d | m | test | ${enforcers.join('; ')} |`).join('\n');
export const binding = (id: string, name: string, ...names: string[]) =>
  ({ id, ref: ref(name), names: names.map((n) => `outer ${n}`) });

export const LEDGER = ledgerText(['R1', 'C7', ref('plain')], ['R2', ref('plain'), ref('slow'), ref('retried')], ['R3', ref('row'), ref('helped')]);
export const BINDINGS = [
  binding('R1', 'plain', 'plain'), binding('R2', 'plain', 'plain'), binding('R2', 'slow', 'slow'),
  binding('R2', 'retried', 'retried'), binding('R3', 'row', 'row y'), binding('R3', 'helped', 'helped'),
];
export const FILES: SourceFile[] = [{ path: A, text: A_TEXT }, { path: CHECK, text: CHECK_TEXT }];
export const input = (over: Partial<Input> = {}): Input =>
  ({ files: FILES, ledger: parseLedger(LEDGER), bindings: BINDINGS, run: RUN, ...over });
