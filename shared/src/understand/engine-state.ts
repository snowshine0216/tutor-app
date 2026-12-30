import { isFixedLine, safeLine } from './leak';
import { photoLeaks } from './photo-leak';
import { lineLanguage } from './language';
import { spokenLine, WRITE_LINE } from './lines';
import type { UnderstandEffect, UnderstandLanguage, UnderstandOutput, UnderstandState, UnderstandStep } from './types';

type LineCheck = 'fixed' | 'photo' | 'explain';

export const languageOf = (item: UnderstandState['item']): UnderstandLanguage =>
  item.subject === 'english' ? 'en' : 'zh';

const fallbackOf = (state: UnderstandState) =>
  state.language === 'en' ? 'Let us look at this question.' : '我们接着看这一题。';

const checked = (text: string, state: UnderstandState, kind: LineCheck) => {
  if (!text || kind === 'fixed' || isFixedLine(text)) return text;
  if (kind === 'photo') return photoLeaks(text, state.item) ? fallbackOf(state) : text;
  return safeLine(text, state.item, fallbackOf(state));
};

const say = (state: UnderstandState, text: string, question: string, kind: LineCheck): Extract<UnderstandEffect, { kind: 'say' }> => {
  const safeText = checked(text, state, kind);
  const safeQuestion = question ? checked(question, state, isFixedLine(question) ? 'fixed' : kind) : '';
  const spoken = spokenLine(safeText, safeQuestion);
  return { kind: 'say', text: spoken, question: safeQuestion, language: lineLanguage(spoken, state.language) };
};

export const speak = (
  state: UnderstandState, text: string, question: string, step: UnderstandStep = state.step, kind: LineCheck = 'fixed',
): UnderstandOutput => {
  const said = say(state, text, question, kind);
  const next = { ...state, step, lastText: said.text, lastQuestion: said.question, pendingCompare: false, pendingExplain: false };
  return { state: next, effects: [said] };
};

export const finish = (state: UnderstandState, text: string, reason: 'done' | 'stopped', kind: LineCheck = 'fixed'): UnderstandOutput => {
  const said = say(state, text, '', kind);
  const next = { ...state, step: reason === 'done' ? 'done' as const : 'stopped' as const, pendingCompare: false, pendingExplain: false, lastText: said.text, lastQuestion: '' };
  return { state: next, effects: [said, { kind: 'end', reason }] };
};

export const finishMeaning = (state: UnderstandState): UnderstandOutput => {
  const meaning = photoLeaks(state.item.meaning, state.item) ? fallbackOf(state) : state.item.meaning;
  return finish({ ...state, present: state.item.parts.map((p) => p.id) }, `${meaning} ${WRITE_LINE[state.language]}`, 'done', 'fixed');
};

export const currentWord = (state: UnderstandState) => state.item.keywords[state.wordIndex];
