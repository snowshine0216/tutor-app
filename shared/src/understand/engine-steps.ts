import {
  againLine, forgotLine, hardQuestion, lookWordsQuestion, missingQuestion, ownWordsQuestion,
  pieceLine, praisePresent, rememberQuestion, sentenceQuestion, tellLines, wordsLine, WORD_LATER, PIECE_FALLBACK,
} from './lines';
import { currentWord, finishMeaning, speak } from './engine-state';
import { remembered } from './remember';
import { MAX_HARD_ROUNDS, MAX_SENTENCE_MISSES, type CompareResult, type UnderstandOutput, type UnderstandState } from './types';

export const openWords = (state: UnderstandState): UnderstandOutput =>
  speak(state, wordsLine(state.item.keywords), lookWordsQuestion(state.language), 'words', 'photo');

export const openSentence = (state: UnderstandState): UnderstandOutput =>
  speak(state, sentenceQuestion(state.language), sentenceQuestion(state.language), 'sentence');

export const askWord = (state: UnderstandState): UnderstandOutput => {
  const word = currentWord(state);
  if (!word) return openSentence({ ...state, wordIndex: 0 });
  const q = rememberQuestion(word.word, state.language);
  return speak(state, q, q, 'remember');
};

const markForgotten = (state: UnderstandState) => {
  const word = currentWord(state);
  if (!word || state.forgottenWords.some((w) => w.word === word.word)) return state.forgottenWords;
  return [...state.forgottenWords, word];
};

const nextWord = (state: UnderstandState): UnderstandOutput =>
  askWord({ ...state, wordIndex: state.wordIndex + 1, forgotten: false });

export const handleRemember = (state: UnderstandState, text: string): UnderstandOutput => {
  const word = currentWord(state);
  if (!word) return openSentence(state);
  if (remembered(text, word.meaning)) return nextWord(state);
  if (!state.forgotten) {
    const q = rememberQuestion(word.word, state.language);
    return speak({ ...state, forgotten: true }, forgotLine(word, state.language), q, 'remember', 'photo');
  }
  return nextWord({ ...state, forgottenWords: markForgotten(state) });
};

const tellMeaning = (state: UnderstandState): UnderstandOutput => {
  const q = ownWordsQuestion(state.language);
  return speak({ ...state, told: true }, tellLines(state.item.parts), q, 'tell', 'photo');
};

export const askHard = (state: UnderstandState): UnderstandOutput => {
  if (state.hardRounds >= MAX_HARD_ROUNDS) return tellMeaning(state);
  const q = hardQuestion(state.language);
  return speak({ ...state, hardRounds: state.hardRounds + 1 }, q, q, 'hard');
};

export const showMeaning = (state: UnderstandState): UnderstandOutput => finishMeaning(state);

export const afterCompare = (state: UnderstandState, result: CompareResult): UnderstandOutput => {
  if (result.kind === 'unsure') {
    const unsure = state.unsure + 1;
    if (unsure >= 2) return tellMeaning({ ...state, unsure });
    return speak({ ...state, unsure }, againLine(state.language), sentenceQuestion(state.language), state.step === 'check' ? 'check' : 'sentence');
  }
  const ready = { ...state, unsure: 0 };
  if (!result.missing.length) return showMeaning({ ...ready, present: result.present });
  if (ready.step === 'tell' || ready.told) return showMeaning(ready);
  if (!result.present.length) return askHard({ ...ready, misses: ready.misses + 1 });
  const misses = ready.misses + 1;
  if (misses >= MAX_SENTENCE_MISSES) return tellMeaning({ ...ready, misses });
  const praise = praisePresent(result.present, ready.item.parts, ready.language);
  const q = missingQuestion(result.missing, ready.item.parts, ready.language);
  return speak({ ...ready, misses, present: result.present }, praise || againLine(ready.language), q, 'check', praise ? 'photo' : 'fixed');
};

export const askCompare = (state: UnderstandState, text: string): UnderstandOutput =>
  ({ state: { ...state, pendingCompare: true, lastText: text }, effects: [{ kind: 'compare', text }] });

export const askExplain = (state: UnderstandState, word: string): UnderstandOutput =>
  ({ state: { ...state, pendingExplain: true, lastText: word }, effects: [{ kind: 'explain', word }] });

export const handleHard = (state: UnderstandState, part: string): UnderstandOutput => {
  const explained = pieceLine(part, state.item, state.language);
  if (explained === PIECE_FALLBACK[state.language]) return askExplain(state, part);
  const q = sentenceQuestion(state.language);
  return speak(state, explained, q, 'sentence', 'photo');
};

export const afterExplain = (state: UnderstandState, line: string | null): UnderstandOutput => {
  const text = line?.trim();
  if (!text) return speak(state, WORD_LATER[state.language], state.lastQuestion);
  return speak(state, text, state.lastQuestion, state.step, 'explain');
};

const foldPiece = (text: string) => text.toLowerCase().replace(/[.?!,。！？]/g, '').replace(/\s+/g, ' ').trim();

export const tapPieces = (item: UnderstandState['item']) => {
  const froms = item.parts.map((p) => p.from).filter((from): from is string => Boolean(from));
  return froms.length === item.parts.length ? froms : item.sentence.split(/(?<=[.!?。！？])/).map((p) => p.trim()).filter(Boolean);
};

export const matchPiece = (state: UnderstandState, text: string) => {
  const said = foldPiece(text);
  return tapPieces(state.item).find((piece) => {
    const printed = foldPiece(piece);
    if (!said || !printed) return false;
    if (said === printed || said.includes(printed)) return true;
    return printed.includes(said) && said.length >= Math.ceil(printed.length / 2);
  }) ?? null;
};
