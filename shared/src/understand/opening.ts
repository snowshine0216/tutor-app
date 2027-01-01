import { safeMeaningPart } from './safe-part';
import { containsWholeMeaning } from './whole-meaning';
import { isAnswerWord, type KeyWord } from './words';
import type { UnderstandItem, UnderstandLanguage } from './types';

export const INVITATION_ZH = '哪里不明白？随便问我。';
export const INVITATION_EN = 'What is unclear? Ask me anything.';

export const languageOf = (item: Pick<UnderstandItem, 'subject'>): UnderstandLanguage =>
  item.subject === 'english' ? 'en' : 'zh';

const cleanMeaning = (text: string): string =>
  text.trim().replace(/[。.!！;；]+$/g, '');

const safeWord = (entry: KeyWord, item: UnderstandItem): KeyWord[] => {
  if (isAnswerWord(entry.word, item.answer)) return [];
  if (item.meaning && containsWholeMeaning(entry.meaning, item.meaning)) return [];
  const meaning = safeMeaningPart(cleanMeaning(entry.meaning), item, `${entry.word} 是什么意思？`);
  return meaning ? [{ ...entry, meaning }] : [];
};

const wordsText = (words: readonly KeyWord[], language: UnderstandLanguage): string => {
  const sep = language === 'en' ? '. ' : '。';
  return words.map(({ word, meaning }) => `${word.trim()} ${cleanMeaning(meaning)}`).join(sep) + sep;
};

export const safeOpeningWords = (item: UnderstandItem): KeyWord[] =>
  item.keywords.flatMap((w) => safeWord(w, item));

export const buildOpening = (item: UnderstandItem): { text: string; language: UnderstandLanguage } => {
  const language = languageOf(item);
  const invite = language === 'en' ? INVITATION_EN : INVITATION_ZH;
  const safeWords = safeOpeningWords(item);
  if (!safeWords.length) {
    const lead = language === 'en' ? 'Let us look at this question together. ' : '我们一起看看这道题。';
    return { text: `${lead}${invite}`, language };
  }
  return { text: `${wordsText(safeWords, language)}${invite}`, language };
};
