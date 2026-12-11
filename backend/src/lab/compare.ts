// Pure: compare what different models read on the same worksheet.
import { itemKeys, norm, normCmp, toNum } from '@tutor/shared';

const CMP_ONLY = /^([<>=＞＜＝]|大于|小于|等于)$/;
const NUMBER_ONLY = /^(-?\d+(\.\d+)?|[零〇一二两三四五六七八九十百]+)$/;

export const readingKey = (s: unknown): string => {
  const flat = String(s ?? '').replace(/\s+/g, '');
  if (CMP_ONLY.test(flat)) return normCmp(flat) ?? flat;
  if (NUMBER_ONLY.test(flat)) return String(toNum(flat));
  return norm(flat);
};

type Reading = { n?: number; part?: string; question: string; student_answer: string };
type Col = { ok: boolean; items?: Reading[] };

// Each item by its key (shared/src/items.ts): a word problem's steps share n but are compared one by one (T51b).
const byItem = (items: Reading[]): Map<string, string> => {
  const keys = itemKeys(items);
  return new Map(items.map((it, i) => [keys[i], `${readingKey(it.question)}|${readingKey(it.student_answer)}`]));
};

/** The question numbers on which the models read something different (any step of the question). */
export const disagreements = (cols: readonly Col[]): number[] => {
  const maps = cols.filter((c) => c.ok && c.items).map((c) => byItem(c.items ?? []));
  if (maps.length < 2) return [];
  const all = [...new Set(maps.flatMap((m) => [...m.keys()]))];
  const differ = all.filter((k) => new Set(maps.map((m) => m.get(k))).size > 1);
  return [...new Set(differ.map((k) => Number(k.split('.')[0])))].sort((a, b) => a - b);
};
