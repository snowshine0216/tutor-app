import { safeLine } from './leak';
import type { UnderstandEffect, UnderstandLanguage, UnderstandOutput, UnderstandState, UnderstandStep } from './types';

export const languageOf = (item: UnderstandState['item']): UnderstandLanguage =>
  item.subject === 'english' ? 'en' : 'zh';

const fallbackOf = (state: UnderstandState) =>
  state.language === 'en' ? 'Let us look at this question.' : '我们接着看这一题。';

const say = (state: UnderstandState, text: string, question: string): Extract<UnderstandEffect, { kind: 'say' }> => ({
  kind: 'say',
  text: safeLine(text, state.item, fallbackOf(state)),
  question: question ? safeLine(question, state.item, fallbackOf(state)) : '',
  language: state.language,
});

export const speak = (state: UnderstandState, text: string, question: string, step: UnderstandStep = state.step): UnderstandOutput => {
  const said = say(state, text, question);
  const next = { ...state, step, lastText: said.text, lastQuestion: said.question, pendingCompare: false };
  return { state: next, effects: [said] };
};

export const finish = (state: UnderstandState, text: string, reason: 'done' | 'stopped'): UnderstandOutput => {
  const said = say(state, text, '');
  const next = { ...state, step: reason === 'done' ? 'done' as const : 'stopped' as const, pendingCompare: false, lastText: said.text, lastQuestion: '' };
  return { state: next, effects: [said, { kind: 'end', reason }] };
};

export const currentWord = (state: UnderstandState) => state.item.keywords[state.wordIndex];
