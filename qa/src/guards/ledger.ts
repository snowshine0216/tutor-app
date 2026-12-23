// The frozen ledger (docs/qa/corrections.md) and its bindings. Only legacy obligations read it from the reviewed base,
// plus the migration tool and parity, which are deleted with the ledger (G6).
export type LedgerRow = { id: string; line: number; level: string; enforcers: string[] };
export type Binding = { id: string; ref: string; names: readonly string[] };

export const LEDGER_FILE = 'docs/qa/corrections.md';
export const BINDINGS_FILE = 'qa/correction-cases.json';

const cells = (line: string) => line.split('|').slice(1, -1).map((c) => c.trim());

export const parseLedger = (text: string): LedgerRow[] => text.split('\n').flatMap((line, i) => {
  if (!/^\|\s*R\d+\s*\|/.test(line)) return [];
  const [id, , , level, enforcer = ''] = cells(line);
  return [{ id, line: i + 1, level, enforcers: enforcer.split(';').map((e) => e.trim()).filter(Boolean) }];
});
