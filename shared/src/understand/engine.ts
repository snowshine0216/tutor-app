// Pure state machine for 帮我读懂 (T151). The page only sees the current turn.
import { childControl, childText } from '../teach/child-language';
import { asksMeaningInChinese } from './language';
import { STOP_LINE, sentenceQuestion, silenceLine } from './lines';
import { finish, languageOf, speak } from './engine-state';
import { interrupt, askedOtherWord } from './interrupt';
import {
  afterCompare, afterExplain, askCompare, askExplain, askHard, askWord, handleHard, handleRemember,
  matchPiece, openSentence, openWords, showMeaning,
} from './engine-steps';
import {
  UNDERSTAND_SILENCE_MS,
  type UnderstandEvent, type UnderstandItem, type UnderstandOutput, type UnderstandState,
} from './types';

const blank = (item: UnderstandItem): UnderstandState => ({
  item, step: item.keywords.length ? 'words' : 'sentence', language: languageOf(item),
  wordIndex: 0, forgotten: false, forgottenWords: [], hardRounds: 0, misses: 0, unsure: 0,
  pendingCompare: false, pendingExplain: false, present: [], lastText: '', lastQuestion: '', told: false,
});

export const startUnderstand = (item: UnderstandItem): UnderstandOutput => {
  const state = blank(item);
  return state.step === 'words' ? openWords(state) : openSentence(state);
};

const withChinese = (state: UnderstandState, text: string): UnderstandState => {
  if (state.language !== 'en') return state;
  if (asksMeaningInChinese(text) || childControl(childText(text)) === 'dont_understand') return { ...state, language: 'zh' };
  if (state.misses >= 2 || (state.forgotten && state.step === 'remember')) return { ...state, language: 'zh' };
  return state;
};

const handleChild = (state: UnderstandState, text: string): UnderstandOutput => {
  const next = withChinese(state, text);
  const cut = interrupt(next, text);
  if (cut) return cut;
  const other = askedOtherWord(text, next);
  if (other) return askExplain(next, other);
  const control = childControl(childText(text));
  if (control === 'stop') return finish(next, STOP_LINE[next.language], 'stopped');
  if (control === 'repeat') return speak(next, next.lastText, next.lastQuestion);
  if (control === 'dont_understand' || /都不懂/.test(text)) {
    if (next.step === 'remember') return handleRemember(next, '不知道');
    return askHard(next);
  }
  return replyAtStep(next, text);
};

const replyAtStep = (state: UnderstandState, text: string): UnderstandOutput => {
  if (state.step === 'words') return askWord(state);
  if (state.step === 'remember') return handleRemember(state, text);
  if (state.step === 'hard') {
    const piece = matchPiece(state, text);
    return piece ? handleHard(state, piece) : askExplain(state, text);
  }
  if (state.step === 'tell') return showMeaning(state);
  if (state.step === 'sentence' || state.step === 'check') return askCompare(state, text);
  return speak(state, state.lastText, state.lastQuestion);
};

export const stepUnderstand = (state: UnderstandState, event: UnderstandEvent): UnderstandOutput => {
  if (state.step === 'done' || state.step === 'stopped') return { state, effects: [{ kind: 'end', reason: state.step === 'done' ? 'done' : 'stopped' }] };
  if (event.type === 'stop') return finish(state, STOP_LINE[state.language], 'stopped');
  if (event.type === 'repeat') return speak(state, state.lastText, state.lastQuestion);
  if (event.type === 'silence') {
    if (event.elapsedMs < UNDERSTAND_SILENCE_MS) return { state, effects: [{ kind: 'wait' }] };
    return speak(state, silenceLine(state.lastQuestion, state.language), state.lastQuestion);
  }
  if (event.type === 'dont_understand') {
    const next = state.language === 'en' ? { ...state, language: 'zh' as const } : state;
    return next.step === 'remember' ? handleRemember(next, '不知道') : askHard(next);
  }
  if (event.type === 'tap') return state.step === 'hard' ? handleHard(state, event.part) : speak(state, state.lastText, state.lastQuestion);
  if (event.type === 'compared') return state.pendingCompare ? afterCompare(state, event.result) : speak(state, state.lastText, state.lastQuestion);
  if (event.type === 'explained') return state.pendingExplain ? afterExplain(state, event.line) : speak(state, state.lastText, state.lastQuestion);
  return handleChild(state, event.text);
};
