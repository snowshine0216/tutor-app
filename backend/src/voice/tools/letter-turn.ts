// T112: pure transition table for missing-letter blank turns. Wrong answers only leave as a Confirmed value.
import { blankSize, setsOf, type BlankReply, type MissingLetters } from '@tutor/shared';
import {
  cleanState, EMPTY_STATE, firstEmpty, nextUnclearLevel, noPrompt, partsForUnclear,
  placePart, stepForUnclear, stepPrompt, toolUnclearLevel, unclearLine, whichPrompt,
  type LetterOpen, type LetterState,
} from './letter-steps';

export type { LetterState };

declare const confirmedBrand: unique symbol;

export type Confirmed = {
  readonly answer: string;
  readonly [confirmedBrand]: true;
};

const CONFIRMED_SET = new WeakSet<Confirmed>();

const makeConfirmed = (answer: string): Confirmed => {
  const value = Object.freeze({ answer }) as Confirmed;
  CONFIRMED_SET.add(value);
  return value;
};

/** Runtime proof that a value was issued by letterTurn's spoken-yes branch. */
export const isConfirmed = (value: unknown): value is Confirmed =>
  typeof value === 'object' && value !== null && CONFIRMED_SET.has(value as Confirmed);

type LetterChannel = 'spoken' | 'tool';

type LetterTurnOutcome =
  | { kind: 'save-right'; answer: string; state: undefined }
  | { kind: 'save-wrong'; confirmed: Confirmed; state: undefined }
  | { kind: 'say'; speak: string; toolNext: string; confirm: boolean; state: LetterState | undefined }
  | { kind: 'pass'; reason: 'skip' | 'stop' | 'repeat' | 'help'; state: undefined };

const formatLetters = (letters: string): string => [...letters.toUpperCase()].join(', ');

const askPrompt = (letters: string): string =>
  (letters.length > 1
    ? `The blanks are the letters "${formatLetters(letters)}". Right?`
    : `The blank is the letter "${letters.toUpperCase()}". Right?`);

const NON_WORD = '[^\\p{L}\\p{N}]';
const GAP_NON_WORD = '[^\\p{L}\\p{N}.!?。！？\\r\\n]';
const SENTENCE_START = `(?:^${NON_WORD}*|[.!?。！？\\r\\n]${GAP_NON_WORD}*)`;

const promptWords = (letters: string): readonly string[] =>
  askPrompt(letters).match(/[\p{L}\p{N}]+/gu) ?? [];

const askedExact = (line: string, letters: string): boolean => {
  const body = promptWords(letters).join(`${NON_WORD}+`);
  return new RegExp(`${SENTENCE_START}${body}${NON_WORD}*$`, 'iu').test(line);
};

const ask = (letters: string, repeats: number, parts: readonly (string | undefined)[] = []): LetterTurnOutcome => {
  const speak = askPrompt(letters);
  return {
    kind: 'say',
    speak,
    toolNext: `先确认她是不是想说字母（问：${speak}），不要判错也不要说答案。`,
    confirm: true,
    state: { open: { letters, repeats }, parts, unclear: 0, offered: false },
  };
};

const sayPlain = (speak: string, state: LetterState | undefined): LetterTurnOutcome => ({
  kind: 'say',
  speak,
  toolNext: speak,
  confirm: false,
  state: cleanState(state ?? EMPTY_STATE),
});

const isRight = (spec: MissingLetters, letters: string): boolean => {
  const sets = setsOf(spec);
  const low = letters.toLowerCase();
  return sets.plainRight.has(low) || sets.missingLetters.has(low);
};

const onUnclear = (spec: MissingLetters, prev: LetterState, channel: LetterChannel, hasNext: boolean): LetterTurnOutcome => {
  if (channel === 'tool') {
    const line = unclearLine(spec, stepForUnclear(spec, prev), toolUnclearLevel(prev.unclear), hasNext);
    return sayPlain(line, { ...prev, open: undefined });
  }
  const level = nextUnclearLevel(prev.unclear);
  const parts = partsForUnclear(spec, prev);
  const line = unclearLine(spec, stepForUnclear(spec, { ...prev, parts }), level, hasNext);
  return sayPlain(line, { open: undefined, parts, unclear: level, offered: level === 3 });
};

const onWhichKeepCount = (spec: MissingLetters, prev: LetterState): LetterTurnOutcome =>
  sayPlain(whichPrompt(spec), { ...prev, open: undefined, parts: partsForUnclear(spec, prev) });

const onYes = (
  spec: MissingLetters, prev: LetterState, channel: LetterChannel, lastLine: string, hasNext: boolean, letters?: string,
): LetterTurnOutcome => {
  const open = prev.open;
  if (letters && (!open || letters !== open.letters)) return onLetters(spec, prev, channel, hasNext, letters);
  if (prev.offered && !letters) {
    if (channel === 'tool') return sayPlain(unclearLine(spec, stepForUnclear(spec, prev), 3, hasNext), prev);
    return { kind: 'pass', reason: hasNext ? 'skip' : 'stop', state: undefined };
  }
  if (!open) return onUnclear(spec, prev, channel, hasNext);
  if (channel === 'tool' || !askedExact(lastLine, open.letters)) return ask(open.letters, open.repeats, prev.parts);
  if (isRight(spec, open.letters)) return { kind: 'save-right', answer: open.letters, state: undefined };
  return { kind: 'save-wrong', confirmed: makeConfirmed(open.letters), state: undefined };
};

const onNo = (spec: MissingLetters, prev: LetterState, channel: LetterChannel, hasNext: boolean, letters?: string): LetterTurnOutcome => {
  const open = prev.open;
  if (letters) return !open || letters !== open.letters ? ask(letters, 0) : sayPlain(noPrompt(spec), undefined);
  if (prev.offered) {
    const parts = partsForUnclear(spec, prev);
    const line = unclearLine(spec, stepForUnclear(spec, { ...prev, parts }), 1, hasNext);
    return sayPlain(line, channel === 'tool' ? prev : { open: undefined, parts, unclear: 1, offered: false });
  }
  return open || prev.parts.some((p) => p !== undefined) ? sayPlain(noPrompt(spec), undefined) : onUnclear(spec, prev, channel, hasNext);
};

const onAskingLetters = (spec: MissingLetters, prev: LetterState, channel: LetterChannel, hasNext: boolean, letters: string): LetterTurnOutcome => {
  const open = prev.open;
  if (!open) return ask(letters, 0);
  if (letters === open.letters) return ask(open.letters, open.repeats, prev.parts);
  if (letters !== 'o' && setsOf(spec).missingLetters.has(letters.toLowerCase())) return ask(letters, 0);
  return onUnclear(spec, prev, channel, hasNext);
};

const onLetters = (
  spec: MissingLetters, prev: LetterState, channel: LetterChannel, hasNext: boolean, letters: string, asking?: boolean,
): LetterTurnOutcome => {
  if (letters.length !== blankSize(spec)) return onUnclear(spec, prev, channel, hasNext);
  if (asking) return onAskingLetters(spec, prev, channel, hasNext, letters);
  const open = prev.open;
  if (!open || letters !== open.letters) return ask(letters, 0);
  if (isRight(spec, letters)) return { kind: 'save-right', answer: letters, state: undefined };
  return open.repeats >= 1 ? onWhichKeepCount(spec, prev) : ask(letters, open.repeats + 1, prev.parts);
};

const onPart = (
  spec: MissingLetters, prev: LetterState, channel: LetterChannel, hasNext: boolean, letters: string, at?: number,
): LetterTurnOutcome => {
  if (channel === 'tool') return onUnclear(spec, prev, 'tool', hasNext);
  const placed = placePart(spec, prev, letters, at);
  if (!placed.ok) return onUnclear(spec, prev, channel, hasNext);
  if (!placed.complete) {
    return sayPlain(stepPrompt(firstEmpty(placed.parts, blankSize(spec))), { open: undefined, parts: placed.parts, unclear: 0, offered: false });
  }
  const joined = placed.parts.join('');
  return isRight(spec, joined) ? { kind: 'save-right', answer: joined, state: undefined } : ask(joined, 0, placed.parts);
};

type TurnInput = {
  blank: MissingLetters;
  state: LetterState | undefined;
  reply: BlankReply;
  channel: LetterChannel;
  lastLine?: string;
  hasNext?: boolean;
};

/** One turn on a missing-letter blank: pure transition from (state, reply, channel, lastLine) to outcome. */
export const letterTurn = ({ blank, state, reply, channel, lastLine = '', hasNext = true }: TurnInput): LetterTurnOutcome => {
  const prev = state ?? EMPTY_STATE;
  if (reply.kind === 'skip' || reply.kind === 'repeat' || reply.kind === 'help') {
    return { kind: 'pass', reason: reply.kind, state: undefined };
  }
  if (reply.kind === 'right') return { kind: 'save-right', answer: reply.answer, state: undefined };
  if (reply.kind === 'sounds') return onWhichKeepCount(blank, prev);
  if (reply.kind === 'yes') return onYes(blank, prev, channel, lastLine, hasNext, reply.letters);
  if (reply.kind === 'no') return onNo(blank, prev, channel, hasNext, reply.letters);
  if (reply.kind === 'letters') return onLetters(blank, prev, channel, hasNext, reply.letters, reply.asking);
  if (reply.kind === 'part') return onPart(blank, prev, channel, hasNext, reply.letters, reply.at);
  if (reply.kind === 'asking' && prev.open) return ask(prev.open.letters, prev.open.repeats, prev.parts);
  return onUnclear(blank, prev, channel, hasNext);
};
