// When a text gives something away, only the part that does so is left out; she still gets the rest.
import { checkUnderstandReply, wordMeaningOk } from './reply-check';
import type { UnderstandItem } from './types';

const MIN_REPLY = 10;
const signs = (text: string): number => text.replace(/[\p{P}\p{S}\s]+/gu, '').length;
const sentencesOf = (text: string): string[] => text.split(/(?<=[。！!？?\n])|(?<=\.)(?=\s)/);

// The sentences of a refused reply that are fine, or undefined when too little is left to answer her.
export const safeReplyPart = (text: string, item: UnderstandItem, childMessage?: string): string | undefined => {
  const kept = sentencesOf(text).filter((s) => signs(s) > 0 && checkUnderstandReply(s, item, childMessage).ok).join('').trim();
  return signs(kept) >= MIN_REPLY && checkUnderstandReply(kept, item, childMessage).ok ? kept : undefined;
};

// An explanation is kept up to the first clause that names the answer.
export const longestSafePart = (text: string, isSafe: (part: string) => boolean, least = 1): string | undefined => {
  const clauses = text.split(/(?=[，,；;。（(])/);
  const cut = clauses.map((_, i) => clauses.slice(0, clauses.length - i).join('').trim());
  return cut.find((part) => signs(part) >= least && !/[（(][^）)]*$/.test(part) && isSafe(part));
};

export const safeMeaningPart = (meaning: string, item: UnderstandItem, asked: string): string | undefined =>
  longestSafePart(meaning, (part) => wordMeaningOk(part, item, asked));
