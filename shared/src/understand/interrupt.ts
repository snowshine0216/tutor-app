import { extractMeaningWord } from '../reading-check';
import { childControl, childText } from '../teach/child-language';
import { CHECK_LINE, HOW_LINE, wordAnswer } from './lines';
import { speak } from './engine-state';
import type { UnderstandOutput, UnderstandState } from './types';

const how = /怎么做|how (?:do|to) (?:i |we )?(?:do|solve)|what(?:'s| is) the method/i;
const checkAnswer = /这个答案对吗|答案对吗|is (?:this|that|my answer) (?:right|correct)|did i get it right/i;

const asksHow = (text: string) => how.test(text);
const asksCheck = (text: string) => checkAnswer.test(text);

const askedWord = (text: string, state: UnderstandState) => {
  const named = extractMeaningWord(text);
  const fold = (s: string) => s.toLowerCase();
  const hit = state.item.keywords.find((k) => named && fold(k.word) === fold(named))
    ?? state.item.keywords.find((k) => fold(text).includes(fold(k.word)) && /什么意思|啥意思|mean/.test(text));
  return hit ?? null;
};

export const interrupt = (state: UnderstandState, text: string): UnderstandOutput | null => {
  if (asksHow(text)) return speak(state, HOW_LINE, state.lastQuestion);
  if (asksCheck(text)) return speak(state, CHECK_LINE, state.lastQuestion);
  const word = askedWord(text, state);
  if (word) return speak(state, wordAnswer(word, state.language), state.lastQuestion);
  if (childControl(childText(text)) === 'stop') return null;
  return null;
};
