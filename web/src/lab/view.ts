// Pure helpers for the Lab page.
import { labRows, type GradedItem } from '@tutor/shared';

export type Provider = 'deepseek' | 'qwen';
export type Effort = 'off' | 'low' | 'medium' | 'high';
export type Choice = { provider: Provider; effort: Effort };

export const sameChoice = (a: Choice, b: Choice) => a.provider === b.provider && a.effort === b.effort;

export const toggleChoice = (list: readonly Choice[], c: Choice): Choice[] =>
  list.some((x) => sameChoice(x, c)) ? list.filter((x) => !sameChoice(x, c)) : [...list, c];

type Col = { ok: boolean; items?: Array<Partial<GradedItem>> };
export const itemRows = labRows<Partial<GradedItem>>;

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
