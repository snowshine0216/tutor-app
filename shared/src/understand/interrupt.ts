import { extractMeaningWord } from '../reading-check';
import { childControl, childText } from '../teach/child-language';
import { CHECK_LINE, HOW_LINE, wordAnswer } from './lines';
import { speak } from './engine-state';
import type { UnderstandOutput, UnderstandState } from './types';

const how = /怎么做|怎么算|怎么写|用加法还是减法|should I add or subtract|how (?:do|to) (?:i |we )?(?:do|solve)|what(?:'s| is) the method/i;
const checkAnswer = /这个答案对吗|答案对吗|is (?:this|that|my answer) (?:right|correct)|did i get it right/i;

const askedWord = (text: string, state: UnderstandState) => {
  const named = extractMeaningWord(text);
  const fold = (s: string) => s.toLowerCase();
  const hit = state.item.keywords.find((k) => named && fold(k.word) === fold(named))
    ?? state.item.keywords.find((k) => fold(text).includes(fold(k.word)) && /什么意思|啥意思|mean/.test(text));
  return hit ?? null;
};

export const askedOtherWord = (text: string, state: UnderstandState) => {
  const named = extractMeaningWord(text);
  if (!named) return /什么意思|啥意思|what does .+ mean/i.test(text) ? text : null;
  const fold = (s: string) => s.toLowerCase();
  return state.item.keywords.some((k) => fold(k.word) === fold(named)) ? null : named;
};

export const interrupt = (state: UnderstandState, text: string): UnderstandOutput | null => {
  if (how.test(text)) return speak(state, HOW_LINE[state.language], state.lastQuestion);
  if (checkAnswer.test(text)) return speak(state, CHECK_LINE[state.language], CHECK_LINE[state.language]);
  const word = askedWord(text, state);
  if (word) return speak(state, wordAnswer(word, state.language), state.lastQuestion, state.step, 'photo');
  if (childControl(childText(text)) === 'stop') return null;
  return null;
};
