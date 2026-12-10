// Pure: compare what different models read on the same worksheet.
import { norm, normCmp, toNum } from '@tutor/shared';

const CMP_ONLY = /^([<>=＞＜＝]|大于|小于|等于)$/;
const NUMBER_ONLY = /^(-?\d+(\.\d+)?|[零〇一二两三四五六七八九十百]+)$/;

export const readingKey = (s: unknown): string => {
  const flat = String(s ?? '').replace(/\s+/g, '');
  if (CMP_ONLY.test(flat)) return normCmp(flat) ?? flat;
  if (NUMBER_ONLY.test(flat)) return String(toNum(flat));
  return norm(flat);
};

type Reading = { n?: number; question: string; student_answer: string };
type Col = { ok: boolean; items?: Reading[] };

const byNumber = (items: Reading[]): Map<number, string> =>
  new Map(items.map((it, i) => [it.n ?? i + 1, `${readingKey(it.question)}|${readingKey(it.student_answer)}`]));

export const disagreements = (cols: readonly Col[]): number[] => {
  const maps = cols.filter((c) => c.ok && c.items).map((c) => byNumber(c.items ?? []));
  if (maps.length < 2) return [];
  const all = [...new Set(maps.flatMap((m) => [...m.keys()]))].sort((a, b) => a - b);
  return all.filter((n) => new Set(maps.map((m) => m.get(n))).size > 1);
};
