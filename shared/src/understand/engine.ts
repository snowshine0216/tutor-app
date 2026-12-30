// Pure state machine for 帮我读懂 (T151). The page only sees the current turn.
import { childControl, childText } from '../teach/child-language';
import {
  againLine, forgotLine, hardQuestion, lookWordsQuestion, missingQuestion, ownWordsQuestion,
  pieceLine, praisePresent, rememberQuestion, sentenceQuestion, silenceLine, tellLines, wordsLine, WRITE_LINE, STOP_LINE,
} from './lines';
import { currentWord, finish, languageOf, speak } from './engine-state';
import { interrupt } from './interrupt';
import {
  MAX_HARD_ROUNDS, MAX_SENTENCE_MISSES, UNDERSTAND_SILENCE_MS,
  type CompareResult, type UnderstandEvent, type UnderstandItem, type UnderstandOutput, type UnderstandState,
} from './types';

const blank = (item: UnderstandItem): UnderstandState => ({
  item, step: item.keywords.length ? 'words' : 'sentence', language: languageOf(item),
  wordIndex: 0, forgotten: false, hardRounds: 0, misses: 0, pendingCompare: false,
  present: [], lastText: '', lastQuestion: '', told: false,
});

const openWords = (state: UnderstandState): UnderstandOutput =>
  speak(state, wordsLine(state.item.keywords), lookWordsQuestion(state.language), 'words');

const openSentence = (state: UnderstandState): UnderstandOutput =>
  speak(state, sentenceQuestion(state.language), sentenceQuestion(state.language), 'sentence');

const askWord = (state: UnderstandState): UnderstandOutput => {
  const word = currentWord(state);
  if (!word) return openSentence({ ...state, wordIndex: 0 });
  const q = rememberQuestion(word.word, state.language);
  return speak(state, q, q, 'remember');
};

export const startUnderstand = (item: UnderstandItem): UnderstandOutput => {
  const state = blank(item);
  return state.step === 'words' ? openWords(state) : openSentence(state);
};

const remembered = (said: string, meaning: string) => {
  const a = said.normalize('NFKC').toLowerCase();
  const b = meaning.normalize('NFKC').toLowerCase();
  return a.includes(b) || b.includes(a) && a.length >= 1;
};

const nextWord = (state: UnderstandState): UnderstandOutput =>
  askWord({ ...state, wordIndex: state.wordIndex + 1, forgotten: false });

const handleRemember = (state: UnderstandState, text: string): UnderstandOutput => {
  const word = currentWord(state);
  if (!word) return openSentence(state);
  if (remembered(text, word.meaning) || remembered(text, word.word)) return nextWord(state);
  if (!state.forgotten) {
    const q = rememberQuestion(word.word, state.language);
    return speak({ ...state, forgotten: true }, forgotLine(word, state.language), q, 'remember');
  }
  return nextWord(state);
};

const askHard = (state: UnderstandState): UnderstandOutput => {
  if (state.hardRounds >= MAX_HARD_ROUNDS) return tellMeaning(state);
  const q = hardQuestion(state.language);
  return speak({ ...state, hardRounds: state.hardRounds + 1 }, q, q, 'hard');
};

const tellMeaning = (state: UnderstandState): UnderstandOutput => {
  const q = ownWordsQuestion(state.language);
  return speak({ ...state, told: true }, tellLines(state.item.parts), q, 'tell');
};

const showMeaning = (state: UnderstandState): UnderstandOutput =>
  finish({ ...state, present: state.item.parts.map((p) => p.id) }, `${state.item.meaning} ${WRITE_LINE}`, 'done');

const afterCompare = (state: UnderstandState, result: CompareResult): UnderstandOutput => {
  if (result.kind === 'unsure') return speak(state, againLine(state.language), sentenceQuestion(state.language), state.step === 'check' ? 'check' : 'sentence');
  if (!result.missing.length) return showMeaning({ ...state, present: result.present });
  if (state.step === 'tell' || state.told) return showMeaning(state);
  if (!result.present.length) return askHard({ ...state, misses: state.misses + 1 });
  const misses = state.misses + 1;
  if (misses >= MAX_SENTENCE_MISSES) return tellMeaning({ ...state, misses });
  const praise = praisePresent(result.present, state.item.parts);
  const q = missingQuestion(result.missing, state.item.parts, state.language);
  const text = praise ? `${praise}。` : againLine(state.language);
  return speak({ ...state, misses, present: result.present }, text, q, 'check');
};

const askCompare = (state: UnderstandState, text: string): UnderstandOutput =>
  ({ state: { ...state, pendingCompare: true, lastText: text }, effects: [{ kind: 'compare', text }] });

const handleHard = (state: UnderstandState, part: string): UnderstandOutput => {
  const explained = pieceLine(part, state.item);
  const q = sentenceQuestion(state.language);
  return speak(state, explained, q, 'sentence');
};

const handleChild = (state: UnderstandState, text: string): UnderstandOutput => {
  const cut = interrupt(state, text);
  if (cut) return cut;
  const control = childControl(childText(text));
  if (control === 'stop') return finish(state, STOP_LINE, 'stopped');
  if (control === 'repeat') return speak(state, state.lastText, state.lastQuestion);
  if (control === 'dont_understand' || /都不懂/.test(text)) {
    if (state.step === 'remember') return handleRemember(state, '不知道');
    return askHard(state);
  }
  if (state.step === 'words') return askWord(state);
  if (state.step === 'remember') return handleRemember(state, text);
  if (state.step === 'hard') return handleHard(state, text);
  if (state.step === 'tell' || state.step === 'sentence' || state.step === 'check') return askCompare(state, text);
  return speak(state, state.lastText, state.lastQuestion);
};

export const stepUnderstand = (state: UnderstandState, event: UnderstandEvent): UnderstandOutput => {
  if (state.step === 'done' || state.step === 'stopped') return { state, effects: [{ kind: 'end', reason: state.step === 'done' ? 'done' : 'stopped' }] };
  if (event.type === 'stop') return finish(state, STOP_LINE, 'stopped');
  if (event.type === 'repeat') return speak(state, state.lastText, state.lastQuestion);
  if (event.type === 'silence') {
    if (event.elapsedMs < UNDERSTAND_SILENCE_MS) return { state, effects: [{ kind: 'wait' }] };
    return speak(state, silenceLine(state.lastQuestion, state.language), state.lastQuestion);
  }
  if (event.type === 'dont_understand') return state.step === 'remember' ? handleRemember(state, '不知道') : askHard(state);
  if (event.type === 'tap') return state.step === 'hard' ? handleHard(state, event.part) : speak(state, state.lastText, state.lastQuestion);
  if (event.type === 'compared') return state.pendingCompare ? afterCompare(state, event.result) : speak(state, state.lastText, state.lastQuestion);
  return handleChild(state, event.text);
};
