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

// A word keeps its explanation up to the first clause that names the answer.
export const safeMeaningPart = (meaning: string, item: UnderstandItem, asked: string): string | undefined => {
  const clauses = meaning.split(/(?=[，,；;。（(])/);
  const cut = clauses.map((_, i) => clauses.slice(0, clauses.length - i).join('').trim());
  return cut.find((part) => signs(part) > 0 && !/[（(][^）)]*$/.test(part) && wordMeaningOk(part, item, asked));
};
