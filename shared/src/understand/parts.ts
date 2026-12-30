// Meaning parts from the photo call. A reply without two to four parts uses the whole meaning as the only part.
import { wordStandsIn } from './words';

export type MeaningPart = { id: string; text: string; from?: string };

const textOf = (value: unknown) => typeof value === 'string' ? value.trim() : '';

const printedFrom = (value: unknown, sentence: string, options: readonly string[]) => {
  const from = textOf(value);
  return from && wordStandsIn(from, sentence, options) ? from : undefined;
};

const named = (value: unknown, sentence: string, options: readonly string[]): MeaningPart[] => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const row = value as Record<string, unknown>;
  return (['who', 'happens', 'asks'] as const).flatMap((id) => {
    const text = textOf(row[id]);
    const from = printedFrom(row[`${id}From`] ?? row.from, sentence, options);
    return text ? [{ id, text, ...(from ? { from } : {}) }] : [];
  });
};

const listed = (value: unknown, sentence: string, options: readonly string[]): MeaningPart[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    const text = textOf(row.text);
    const id = textOf(row.id) || `p${index + 1}`;
    const from = printedFrom(row.from, sentence, options);
    return text ? [{ id, text, ...(from ? { from } : {}) }] : [];
  });
};

export function meaningParts(raw: unknown, meaning: string, sentence = '', options: readonly string[] = []): MeaningPart[] {
  const parts = listed(raw, sentence, options).length ? listed(raw, sentence, options) : named(raw, sentence, options);
  if (parts.length >= 2 && parts.length <= 4) return parts;
  return [{ id: 'all', text: meaning }];
}
