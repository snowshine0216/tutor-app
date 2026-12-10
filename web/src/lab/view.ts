// Pure helpers for the Lab page.
import type { GradedItem } from '@tutor/shared';

export type Provider = 'deepseek' | 'qwen';
export type Effort = 'off' | 'low' | 'medium' | 'high';
export type Choice = { provider: Provider; effort: Effort };

export const sameChoice = (a: Choice, b: Choice) => a.provider === b.provider && a.effort === b.effort;

export const toggleChoice = (list: readonly Choice[], c: Choice): Choice[] =>
  list.some((x) => sameChoice(x, c)) ? list.filter((x) => !sameChoice(x, c)) : [...list, c];

type Col = { ok: boolean; items?: Array<Partial<GradedItem>> };
export type ItemRow = { n: number; cells: Array<Partial<GradedItem> | null> };

const numbered = (c: Col): Map<number, Partial<GradedItem>> =>
  new Map(c.ok ? (c.items ?? []).map((it, i) => [it.n ?? i + 1, it] as const) : []);

export const itemRows = (cols: readonly Col[]): ItemRow[] => {
  const maps = cols.map(numbered);
  const ns = [...new Set(maps.flatMap((m) => [...m.keys()]))].sort((a, b) => a - b);
  return ns.map((n) => ({ n, cells: maps.map((m) => m.get(n) ?? null) }));
};

const usd = (v: number) => `$${v.toFixed(5)}`;
const cny = (v: number) => `¥${v.toFixed(4)}`;

export const fmtCost = (cost: number, currency: 'USD' | 'CNY', fx: number): string =>
  currency === 'USD' ? `${usd(cost)} · ${cny(cost * fx)}` : `${cny(cost)} · ${usd(cost / fx)}`;

export const fmtSec = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

export type TruthItem = { n: number; question?: string; answer: string };

export const truthFromColumn = (c: Col): TruthItem[] =>
  c.ok ? (c.items ?? []).map((it, i) => ({ n: it.n ?? i + 1, question: it.question ?? '', answer: it.student_answer ?? '' })) : [];

export const setAnswer = <T extends TruthItem>(truth: readonly T[], n: number, answer: string): T[] =>
  truth.map((t) => (t.n === n ? { ...t, answer } : t));

export const fmtPct = (x: number): string => `${Math.round(x * 100)}%`;
