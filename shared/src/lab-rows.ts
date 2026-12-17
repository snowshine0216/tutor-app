// Lab comparison and display must use exactly the same rows, including omissions and extra readings.
import { itemKeys, pairItems, type Numbered } from './items';

type Scored = { key: string; n: number; part?: string; at: number | null };
type Column<T> = { ok: boolean; items?: T[]; score?: { items: Scored[] } };
type Row<T> = { key: string; n: number; part?: string; cells: (T | null)[] };

const unused = <T>(items: T[], indices: (number | null)[]) => items.filter((_, i) => !indices.includes(i));

// Without a label the first reader supplies the initial order. Append newly seen items as later readers arrive.
const unscoredRows = <T extends Numbered>(columns: T[][], prefix: string): Row<T>[] => {
  const rows = columns.reduce<(Row<T> & { anchor: T })[]>((previous, items, i) => {
    const pairs = pairItems(previous.map((r) => r.anchor), items);
    const aligned = previous.map((r, j) => ({ ...r, cells: [...r.cells, pairs[j]?.reading ?? null] }));
    const extra = items.flatMap((it, j) => {
      if (pairs.some((p) => p.at === j)) return [];
      const n = it.n ?? j + 1;
      return [{ key: '', n, part: it.part, anchor: { ...it, n }, cells: [...Array<null>(i).fill(null), it] }];
    });
    return [...aligned, ...extra];
  }, []);
  const keys = itemKeys(rows);
  return rows.map(({ n, part, cells }, i) => ({ key: prefix + keys[i], n, part, cells })).sort((a, b) => a.n - b.n);
};

export const labRows = <T extends Numbered>(cols: readonly Column<T>[]): Row<T>[] => {
  const label = cols.find((c) => c.score)?.score;
  const items = cols.map((c) => c.ok ? c.items ?? [] : []);
  if (!label) return unscoredRows(items, '');
  const rows = label.items.map(({ key, n, part }, i) => ({
    key, n, part, cells: cols.map((col, j) => {
      const at = col.score?.items[i]?.at;
      return at == null ? null : items[j]?.[at] ?? null;
    }),
  }));
  const extras = cols.map((c, j) => unused(items[j] ?? [], c.score?.items.map((s) => s.at) ?? []));
  return [...rows, ...unscoredRows(extras, 'extra-')];
};
