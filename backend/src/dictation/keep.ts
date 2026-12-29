import { correctionHunks, type Hunk } from './keep-align';
import { changesFitCharacters } from './keep-characters';
import { removesRepeat } from './keep-repeat';
import { sentencesSurvive } from './keep-sentence-coverage';
import { crossesSentence, isNegation, tokenizeCorrection } from './keep-tokens';
import { numberGroups, protectedToken } from './keep-numbers';

const touchesNumber = (tokenized: Tokenized, at: number, count: number): boolean =>
  tokenized.tokens.slice(at, at + count).some((_, i) => protectedToken(tokenized.tokens, at + i, tokenized.numerals));

type Tokenized = ReturnType<typeof tokenizeCorrection>;

export const allowedHunk = (original: Tokenized, next: Tokenized, h: Hunk): boolean => {
  const { tokens: heard } = original;
  const { tokens: corrected } = next;
  if (touchesNumber(original, h.heardAt, h.deleted) || touchesNumber(next, h.correctedAt, h.inserted)) return false;
  if (!h.deleted) return false;
  if (!h.inserted) return removesRepeat(heard, h.heardAt, h.deleted, original.sentenceEnds, original.numerals);
  if (crossesSentence(original.sentenceEnds, h.heardAt, h.deleted)
    || crossesSentence(next.sentenceEnds, h.correctedAt, h.inserted)) return false;
  if (heard.slice(h.heardAt, h.heardAt + h.deleted).some(isNegation)
    || corrected.slice(h.correctedAt, h.correctedAt + h.inserted).some(isNegation)) return false;
  return Math.max(h.deleted, h.inserted) <= 4 && Math.abs(h.deleted - h.inserted) <= 1;
};

const changesInRange = (hunks: readonly Hunk[], heardLength: number): boolean => {
  // Count a replacement once per paired token and charge any extra insertion at the end of its heard span.
  const positions = hunks.filter((h) => h.inserted).flatMap((h) =>
    Array.from({ length: Math.max(h.deleted, h.inserted) }, (_, i) =>
      h.heardAt + Math.min(i, h.deleted - 1)));
  const maxChanges = Math.max(1, Math.floor(heardLength / 3));
  if (positions.length > maxChanges) return false;
  return positions.every((at, i) => i < 4 || at - positions[i - 4] >= 12);
};

const replacesClause = (heard: Tokenized, corrected: readonly string[], h: Hunk): boolean => {
  if (!h.inserted) return false;
  const end = h.heardAt + h.deleted;
  const deleted = heard.tokens.slice(h.heardAt, end);
  const inserted = corrected.slice(h.correctedAt, h.correctedAt + h.inserted);
  // Joining or splitting a word can change token boundaries while keeping the same letters.
  if (deleted.join('') === inserted.join('')) return false;
  return heard.clauseEnds.some((clauseEnd, i) => {
    const start = heard.clauseEnds[i - 1] ?? 0;
    return clauseEnd - start >= 2 && h.heardAt <= start && clauseEnd <= end;
  });
};

export const keepCorrection = (heard: string, corrected: string): boolean => {
  const next = tokenizeCorrection(corrected);
  if (!/[^\s\p{P}]/u.test(corrected.normalize('NFKC'))) return false;
  if (next.punctuationCount > next.tokens.length + 3) return false;
  const original = tokenizeCorrection(heard);
  if (JSON.stringify(numberGroups(original.tokens, original.breaks, original.numerals))
    !== JSON.stringify(numberGroups(next.tokens, next.breaks, next.numerals))) return false;
  const hunks = correctionHunks(original.tokens, next.tokens);
  return hunks.every((h) => allowedHunk(original, next, h) && !replacesClause(original, next.tokens, h))
    && changesInRange(hunks, original.tokens.length)
    && changesFitCharacters(original.tokens, next.tokens, hunks)
    && sentencesSurvive(original.tokens.length, original.sentenceEnds, hunks.map((h) => [h.heardAt, h.deleted]))
    && sentencesSurvive(next.tokens.length, next.sentenceEnds, hunks.map((h) => [h.correctedAt, h.inserted]));
};
