import { photoLeaks, tapPieces } from '@tutor/shared';
import type { UnderstandOutput, UnderstandState, UnderstandTurn } from '@tutor/shared';

const STEP_N: Record<UnderstandState['step'], number> = {
  words: 1, remember: 2, sentence: 3, hard: 4, check: 5, tell: 5, done: 6, stopped: 6,
};

export const publicUnderstandTurn = (out: UnderstandOutput, session: string): UnderstandTurn => {
  const { state } = out;
  const said = out.effects.filter((e) => e.kind === 'say');
  const last = said.at(-1);
  const ended = state.step === 'done' || state.step === 'stopped';
  return {
    kind: 'turn', session, step: STEP_N[state.step], steps: 6,
    question: last && last.kind === 'say' ? last.question : '',
    lines: said.flatMap((e) => e.kind === 'say' && e.text ? [{ text: e.text, language: e.language }] : []),
    ended, wait: out.effects.some((e) => e.kind === 'wait'),
    ...(state.step === 'words' || state.step === 'remember' ? { words: state.item.keywords } : {}),
    ...(state.step === 'hard' ? { pieces: tapPieces(state.item) } : {}),
    ...(state.forgottenWords.length ? { forgotten: state.forgottenWords } : {}),
    ...(state.step === 'done' ? { parts: state.item.parts } : {}),
    ...(state.step === 'done' && !photoLeaks(state.item.meaning, state.item) ? { meaning: state.item.meaning } : {}), // the engine did not say it either
  };
};
