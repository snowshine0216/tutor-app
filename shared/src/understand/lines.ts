import type { KeyWord } from './words';
import type { MeaningPart } from './parts';
import type { UnderstandItem, UnderstandLanguage } from './types';

export const HOW_LINE = { zh: '先试一试，写完我们一起看。', en: 'Try first. We will look together after you write.' };
export const CHECK_LINE = { zh: '先把这页写完，再去检查作业一起看。', en: 'Finish this page first, then we can check together.' };
export const WRITE_LINE = { zh: '看懂啦！去写吧，整页写完再检查。', en: 'You understand it. Go and write, then check the whole page.' };
export const STOP_LINE = { zh: '好，我们先停在这里。', en: 'Okay, we can stop here.' };
export const WORD_LATER = { zh: '这个词我们一会儿一起看。', en: 'We will look at this word together in a moment.' };
export const REST_LINE = { zh: '我们先休息一下，想看的时候再点「帮我读懂」。', en: 'Let us rest for now. Tap 帮我读懂 when you want to look again.' };
export const PIECE_FALLBACK = { zh: '我们看这一小句。', en: 'Let us look at this small part.' };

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
  if (part?.id === 'happens') return language === 'en' ? 'What else does it say?' : '它还说了什么？';
  return language === 'en' ? 'What is still missing?' : '还少了哪一部分？';
};

// The photo call sometimes ends a part with its own full stop.
const bare = (text: string) => text.replace(/[。.，,；;\s]+$/, '');

export const praisePresent = (present: readonly string[], parts: readonly MeaningPart[], language: UnderstandLanguage) => {
  const bits = parts.filter((p) => present.includes(p.id)).map((p) => bare(p.text));
  if (!bits.length) return '';
  return language === 'en' ? `Yes, ${bits.join(', ')}.` : `对，${bits.join('，')}。`;
};

export const tellLines = (parts: readonly MeaningPart[]) => parts.map((p) => bare(p.text)).join('。') + '。';

export const ownWordsQuestion = (language: UnderstandLanguage) =>
  language === 'en' ? 'Can you say it in your own words?' : '你能用自己的话说一遍吗？';

export const wordAnswer = (item: KeyWord, language: UnderstandLanguage) =>
  language === 'en' ? `${item.word} means ${item.meaning}.` : `${item.word} 是${item.meaning}。`;

const fold = (text: string) => text.toLowerCase();

const keysIn = (piece: string, item: UnderstandItem) =>
  item.keywords.filter((k) => fold(piece).includes(fold(k.word)));

export const pieceLine = (part: string, item: UnderstandItem, language: UnderstandLanguage) => {
  const hit = item.parts.find((p) => p.from && (fold(part).includes(fold(p.from)) || fold(p.from).includes(fold(part))))
    ?? item.parts.find((p) => fold(part).includes(fold(p.text)) || fold(p.text).includes(fold(part)));
  const keys = keysIn(hit?.from ?? part, item).map((k) => wordAnswer(k, language)).join('');
  if (hit) return `${bare(hit.text)}。${keys}`;
  if (keys) return keys;
  return PIECE_FALLBACK[language];
};

export const silenceLine = (question: string, language: UnderstandLanguage) =>
  language === 'en' ? `I am here. ${question}` : `我在这儿。${question}`;

export const spokenLine = (text: string, question: string) => {
  if (!question || text.includes(question)) return text;
  const gap = /[.!?]$/.test(text) ? ' ' : /[。！？]$/.test(text) ? '' : (/[A-Za-z]/.test(text) && !/\p{Script=Han}/u.test(text) ? '. ' : '');
  return `${text}${gap}${question}`;
};
