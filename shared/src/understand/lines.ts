import type { KeyWord } from './words';
import type { MeaningPart } from './parts';
import type { UnderstandItem, UnderstandLanguage } from './types';

export const HOW_LINE = '先试一试，写完我们一起看。';
export const CHECK_LINE = '先把这页写完，再去检查作业一起看，好吗？';
export const WRITE_LINE = '看懂啦！去写吧，整页写完再检查。';
export const STOP_LINE = '好，我们先停在这里。';

export const wordsLine = (words: readonly KeyWord[]) =>
  words.map(({ word, meaning }) => `${word} ${meaning}`).join('。') + '。';

export const lookWordsQuestion = (language: UnderstandLanguage) =>
  language === 'en' ? 'Can you look at these words?' : '这些词你看一看，好吗？';

export const rememberQuestion = (word: string, language: UnderstandLanguage) =>
  language === 'en' ? `What does ${word} mean?` : `${word} 是什么意思？`;

export const forgotLine = (item: KeyWord, language: UnderstandLanguage) =>
  language === 'en' ? `${item.word} means ${item.meaning}.` : `${item.word} 是${item.meaning}。`;

export const sentenceQuestion = (language: UnderstandLanguage) =>
  language === 'en' ? 'What is this whole sentence about?' : '现在看整句话，它在讲什么？';

export const hardQuestion = (language: UnderstandLanguage) =>
  language === 'en' ? 'Which part is hard? You can tap it.' : '是哪里看不懂？点一下也可以。';

export const againLine = (language: UnderstandLanguage) =>
  language === 'en' ? 'I did not catch that. Can you say it again?' : '我没听清，你再说一遍好吗？';

export const missingQuestion = (missing: readonly string[], parts: readonly MeaningPart[], language: UnderstandLanguage) => {
  if (missing.includes('asks') || missing.length === 1 && parts.find((p) => p.id === missing[0])?.id === 'asks') {
    return language === 'en' ? 'What does it ask us at the end?' : '那它最后问我们什么？';
  }
  const part = parts.find((p) => p.id === missing[0]);
  if (part?.id === 'who') return language === 'en' ? 'Who is it about?' : '它在讲谁？';
  if (part?.id === 'happens') return language === 'en' ? 'What happens?' : '后来怎么了？';
  return language === 'en' ? 'What is still missing?' : '还少了哪一部分？';
};

export const praisePresent = (present: readonly string[], parts: readonly MeaningPart[]) =>
  parts.filter((p) => present.includes(p.id)).map((p) => p.text).join('，');

export const tellLines = (parts: readonly MeaningPart[]) => parts.map((p) => p.text).join('。') + '。';

export const ownWordsQuestion = (language: UnderstandLanguage) =>
  language === 'en' ? 'Can you say it in your own words?' : '你能用自己的话说一遍吗？';

export const wordAnswer = (item: KeyWord, language: UnderstandLanguage) =>
  language === 'en' ? `${item.word} means ${item.meaning}.` : `${item.word} 是${item.meaning}。`;

export const pieceLine = (part: string, item: UnderstandItem) => {
  const fold = (text: string) => text.toLowerCase();
  const word = item.keywords.find((k) => fold(part).includes(fold(k.word)));
  if (word) return `${word.word} 是${word.meaning}。`;
  const hit = item.parts.find((p) => part.includes(p.text) || p.text.includes(part));
  return hit ? `${hit.text}。` : '我们看这一小句。';
};

export const silenceLine = (question: string, language: UnderstandLanguage) =>
  language === 'en' ? `I am here. ${question}` : `我在这儿。${question}`;
