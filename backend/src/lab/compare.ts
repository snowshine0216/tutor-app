// Pure: compare what different models read on the same worksheet.
import { labRows, norm, normCmp, toNum } from '@tutor/shared';

const CMP_ONLY = /^([<>=＞＜＝]|大于|小于|等于)$/;
const NUMBER_ONLY = /^(-?\d+(\.\d+)?|[零〇一二两三四五六七八九十百]+)$/;
// "9 10 11", "9,10,11" and "9、10、11" are one list of numbers (R63).
const NUMBER_LIST = /^\d+([\s,，、]+\d+)+$/;

export const readingKey = (s: unknown): string => {
  const trimmed = String(s ?? '').trim();
  if (NUMBER_LIST.test(trimmed)) return trimmed.split(/[\s,，、]+/).join(',');
  const flat = String(s ?? '').replace(/\s+/g, '');
  if (CMP_ONLY.test(flat)) return normCmp(flat) ?? flat;
  if (NUMBER_ONLY.test(flat)) return String(toNum(flat));
  return norm(flat);
};

type Reading = { n?: number; part?: string; question: string; student_answer: string };
type Col = { ok: boolean; items?: Reading[] };

/** The question numbers on which the models read something different (any step of the question). */
export const disagreements = (cols: readonly Col[]): number[] => {
  const successful = cols.filter((c) => c.ok && c.items);
  if (successful.length < 2) return [];
  const key = (it: Reading | null) => it && [readingKey(it.question), readingKey(it.student_answer)].join('|');
  const differ = labRows(successful).filter((row) => new Set(row.cells.map(key)).size > 1);
  return [...new Set(differ.map((row) => row.n))].sort((a, b) => a - b);
};
