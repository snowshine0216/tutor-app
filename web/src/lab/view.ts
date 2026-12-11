// Pure helpers for the Lab page.
import { itemKeys, type GradedItem } from '@tutor/shared';

export type Provider = 'deepseek' | 'qwen';
export type Effort = 'off' | 'low' | 'medium' | 'high';
export type Choice = { provider: Provider; effort: Effort };

export const sameChoice = (a: Choice, b: Choice) => a.provider === b.provider && a.effort === b.effort;

export const toggleChoice = (list: readonly Choice[], c: Choice): Choice[] =>
  list.some((x) => sameChoice(x, c)) ? list.filter((x) => !sameChoice(x, c)) : [...list, c];

type Col = { ok: boolean; items?: Array<Partial<GradedItem>> };
export type ItemRow = { key: string; n: number; part?: string; cells: Array<Partial<GradedItem> | null> };

// One row per item, keyed as shared/src/items.ts: the steps of a word problem (算式 / 答) share n but get a row each (T51b).
const keyed = (c: Col): Map<string, Partial<GradedItem>> => {
  const items = c.ok ? (c.items ?? []) : [];
  const keys = itemKeys(items);
  return new Map(items.map((it, i) => [keys[i], it] as const));
};
const order = (k: string) => k.split('.').map(Number);
const byKey = (a: string, b: string) => order(a)[0] - order(b)[0] || (order(a)[1] ?? 1) - (order(b)[1] ?? 1);

export const itemRows = (cols: readonly Col[]): ItemRow[] => {
  const maps = cols.map(keyed);
  const keys = [...new Set(maps.flatMap((m) => [...m.keys()]))].sort(byKey);
  return keys.map((key) => {
    const cells = maps.map((m) => m.get(key) ?? null);
    const part = cells.find((c) => c?.part)?.part;
    return { key, n: order(key)[0], ...(part ? { part } : {}), cells };
  });
};

const usd = (v: number) => `$${v.toFixed(5)}`;
const cny = (v: number) => `¥${v.toFixed(4)}`;

export const fmtCost = (cost: number, currency: 'USD' | 'CNY', fx: number): string =>
  currency === 'USD' ? `${usd(cost)} · ${cny(cost * fx)}` : `${cny(cost)} · ${usd(cost / fx)}`;

export const fmtSec = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

export type TruthItem = { n: number; part?: string; question?: string; answer: string };

// Keeps each step's name (算式 / 答), so the label is matched by step, not only by order (T51b).
export const truthFromColumn = (c: Col): TruthItem[] =>
  c.ok ? (c.items ?? []).map((it, i) => ({
    n: it.n ?? i + 1, ...(it.part ? { part: it.part } : {}), question: it.question ?? '', answer: it.student_answer ?? '',
  })) : [];

/** Replaces the answer of the item at `index`: the steps of a word problem share n, so n cannot pick one (T51b). */
export const setAnswer = <T extends TruthItem>(truth: readonly T[], index: number, answer: string): T[] =>
  truth.map((t, i) => (i === index ? { ...t, answer } : t));

export const fmtPct = (x: number): string => `${Math.round(x * 100)}%`;
