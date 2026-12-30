// Meaning parts from the photo call. A reply without two to four parts uses the whole meaning as the only part.
export type MeaningPart = { id: string; text: string };

const textOf = (value: unknown) => typeof value === 'string' ? value.trim() : '';

const named = (value: unknown): MeaningPart[] => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const row = value as Record<string, unknown>;
  return (['who', 'happens', 'asks'] as const).flatMap((id) => {
    const text = textOf(row[id]);
    return text ? [{ id, text }] : [];
  });
};

const listed = (value: unknown): MeaningPart[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    const text = textOf(row.text);
    const id = textOf(row.id) || `p${index + 1}`;
    return text ? [{ id, text }] : [];
  });
};

export function meaningParts(raw: unknown, meaning: string): MeaningPart[] {
  const parts = listed(raw).length ? listed(raw) : named(raw);
  if (parts.length >= 2 && parts.length <= 4) return parts;
  return [{ id: 'all', text: meaning }];
}
