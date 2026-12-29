// Pure: one reader's label sheet, written and read back (docs/SPEC-rubrics.md §2). The sum of each example shows
// whether it was changed by hand.
import { parse, stringify } from 'yaml';
import { z } from 'zod';
import { currentOf, fingerprintOf, hashOf, type Card } from './cards';
import type { Example } from './examples';

type Role = 'parent' | 'second';
export type Label = '' | 'PASS' | 'FAIL' | 'NA';
export type Row = Example & { id: string; label: Label; why: string };
export type Sheet = { file: string; rubric: string; version: string; fingerprint: string; batch: number; count?: number; reader: string; rows: Row[] };

const HEADER = (role: Role) => [
  '# Label sheet. Read the card, then for each example fill label: with PASS, FAIL or NA (does not apply).',
  '# If the evidence is missing, leave label: empty and say why. Put a why: with # or : in quotes.',
  '# Do not change anything else, and do not look at the other sheet.',
  ...(role === 'second' ? ['# reader: write person or agent.'] : []),
  '',
].join('\n');

const sumOf = (e: Example & { id: string }) => hashOf([e.id, e.from, e.source, e.show]);
const idAt = (k: number) => `x${String(k + 1).padStart(2, '0')}`;

export const renderSheet = (card: Card, batch: number, examples: readonly Example[], role: Role): string => {
  const { history: _h, ...wording } = card;
  const { version, fingerprint } = currentOf(card);
  const rows = examples.map((e, k) => {
    const row = { id: idAt(k), ...e };
    return { ...row, sum: sumOf(row), label: null, why: null };
  });
  return HEADER(role) + stringify(
    { rubric: card.id, version, fingerprint, batch, count: rows.length, ...(role === 'second' ? { reader: null } : {}), card: wording, examples: rows },
    { nullStr: '', lineWidth: 0 },
  );
};

const str = z.string();
const free = z.unknown().optional().transform((v) => String(v ?? '').normalize('NFKC').trim());
const row = z.object({ id: str, from: str, source: str, show: str, sum: str, label: z.unknown(), why: z.unknown().optional().transform((v) => String(v ?? '').trim()) });
const sheet = z.object({
  rubric: str, version: str, fingerprint: str, batch: z.number(), count: z.int().positive().optional(), reader: free,
  card: z.record(str, z.unknown()), examples: z.array(row),
});

const labelOf = (raw: unknown, where: string): Label => {
  const word = String(raw ?? '').normalize('NFKC').trim().toUpperCase();
  if (word === '' || word === 'PASS' || word === 'FAIL' || word === 'NA') return word;
  throw new Error(`${where}: label ${String(raw)} is not a label: write PASS, FAIL, NA or leave it empty`);
};

const rowOf = ({ sum, label, ...r }: z.infer<typeof row>, file: string, k: number): Row => {
  if (r.id !== idAt(k)) throw new Error(`${file}: expected example ${idAt(k)}, found ${r.id}; restore the original rows in order`);
  if (sum !== sumOf(r)) throw new Error(`${file}: ${r.id}: the example was changed; put it back (change only label and why)`);
  return { ...r, label: labelOf(label, `${file}: ${r.id}`) };
};

const parsed = (text: string, file: string): unknown => {
  try { return parse(text); } catch (e) { throw new Error(`${file}: cannot read the YAML (put a why with # or : in quotes): ${(e as Error).message}`); }
};

export const readSheet = (text: string, file: string): Sheet => {
  const r = sheet.safeParse(parsed(text, file));
  if (!r.success) throw new Error(`${file}: not a label sheet (${r.error.issues[0].path.join('.')}); restore it from git`);
  const { examples, card, ...head } = r.data;
  if (head.count !== undefined && examples.length !== head.count) {
    throw new Error(`${file}: count is ${head.count}, found ${examples.length} examples; restore the original rows`);
  }
  if (fingerprintOf(card) !== head.fingerprint) throw new Error(`${file}: the card copy does not match the sheet fingerprint; restore it or follow Confirm in docs/qa/rubrics.md`);
  return { file, ...head, rows: examples.map((x, k) => rowOf(x, file, k)) };
};
