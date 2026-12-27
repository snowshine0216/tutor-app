import { childText } from './child-language';
import { NUMBER_TOKEN } from './numbers';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const boundary = (text: string) => /^[a-z0-9]/i.test(text) ? '\\b' : '';
const negative = /不|没|无|别|还是|或者|\b(?:not|no|or)\b/i;
const numbers = new RegExp(NUMBER_TOKEN, 'gi');

const hitsIn = (text: string, keys: readonly string[]) => keys.flatMap((key) => {
  const value = childText(key);
  if (!value) return [];
  const phrase = new RegExp(`${boundary(value)}${escape(value)}${boundary([...value].at(-1) ?? '')}`, 'gi');
  return [...text.matchAll(phrase)].map((match) => ({ key, start: match.index, end: match.index + value.length }));
});

const fits = (left: string, right: string, context: string): boolean => {
  const sides = [left, right].map((s) => s.replace(/^[\s,，:：]+|[\s,，:：]+$/g, ''));
  if (sides.some((s) => negative.test(s) || /[。.!?？]/.test(s))) return false;
  return sides.every((s) => !s || (s.length > 1 && context.includes(s)) ||
    (s.endsWith('是') && context.includes(s.slice(0, -1))) ||
    (/^小[^\s]$/u.test(s) && context.includes(s.slice(1))));
};

// The extra words must be local to the question. Every other disjoint answer span blocks the reading.
export const contextualAnswer = (text: string, context: string, keys: readonly string[]): string | undefined => {
  if (text.length > 32 || (text.match(numbers)?.length ?? 0) > 1) return undefined;
  const hits = hitsIn(text, keys);
  const longest = hits.filter((h) => !hits.some((o) => o.start <= h.start && o.end >= h.end && o.end - o.start > h.end - h.start));
  if (longest.length !== 1) return undefined;
  const hit = longest[0]!;
  const left = text.slice(0, hit.start), right = text.slice(hit.end);
  if ((left.match(numbers)?.length ?? 0) + (right.match(numbers)?.length ?? 0) > 0) return undefined;
  const source = childText(context);
  if (right.trim() && !source.includes(text.slice(hit.start))) return undefined;
  return fits(left, right, source) ? hit.key : undefined;
};
