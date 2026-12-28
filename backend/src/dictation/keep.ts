import { correctionHunks, type Hunk } from './keep-align';
import { removesRepeat } from './keep-repeat';
import { correctionTokens, protectedToken } from './keep-tokens';

const touchesNumber = (tokens: readonly string[], at: number, count: number): boolean =>
  tokens.slice(at, at + count).some((_, i) => protectedToken(tokens, at + i));

const allowedHunk = (heard: readonly string[], corrected: readonly string[], h: Hunk): boolean => {
  if (touchesNumber(heard, h.heardAt, h.deleted) || touchesNumber(corrected, h.correctedAt, h.inserted)) return false;
  if (!h.deleted) return false;
  if (!h.inserted) return removesRepeat(heard, h.heardAt, h.deleted);
  return Math.max(h.deleted, h.inserted) <= 4 && Math.abs(h.deleted - h.inserted) <= 1;
};

const changesInRange = (hunks: readonly Hunk[], heardLength: number): boolean => {
  // Count a replacement once per paired token and charge any extra insertion at the end of its heard span.
  const positions = hunks.filter((h) => h.inserted).flatMap((h) =>
    Array.from({ length: Math.max(h.deleted, h.inserted) }, (_, i) =>
      h.heardAt + Math.min(i, h.deleted - 1)));
  if (positions.length > Math.max(2, heardLength / 3)) return false;
  return positions.every((at, i) => i < 4 || at - positions[i - 4] >= 12);
};

export const keepCorrection = (heard: string, corrected: string): boolean => {
  const next = correctionTokens(corrected);
  if (!next.length || !/[^\s\p{P}]/u.test(corrected.normalize('NFKC'))) return false;
  const original = correctionTokens(heard);
  const hunks = correctionHunks(original, next);
  return hunks.every((h) => allowedHunk(original, next, h)) && changesInRange(hunks, original.length);
};
