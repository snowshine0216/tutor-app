// T112: pure transition table for missing-letter blank turns. Wrong answers only leave as a Confirmed value.
import { blankSize, setsOf, type BlankReply, type MissingLetters } from '@tutor/shared';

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

export type LetterOpen = {
  readonly letters: string;
  readonly repeats: number;
};

type LetterChannel = 'spoken' | 'tool';

type LetterTurnOutcome =
  | { kind: 'save-right'; answer: string; open: undefined }
  | { kind: 'save-wrong'; confirmed: Confirmed; open: undefined }
  | { kind: 'say'; speak: string; toolNext: string; confirm: boolean; open: LetterOpen | undefined }
  | { kind: 'pass'; reason: 'skip' | 'repeat' | 'help'; open: undefined };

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

const whichPrompt = (spec: MissingLetters): string =>
  (blankSize(spec) > 1
    ? 'Which letters are missing? Just tell me the letters.'
    : 'Which letter is missing? Just tell me the letter.');

const noPrompt = (spec: MissingLetters): string =>
  (blankSize(spec) > 1
    ? 'Okay. Which letters go in the blanks?'
    : 'Okay. Which letter goes in the blank?');

const ask = (letters: string, repeats: number): LetterTurnOutcome => {
  const speak = askPrompt(letters);
  return {
    kind: 'say',
    speak,
    toolNext: `先确认她是不是想说字母（问：${speak}），不要判错也不要说答案。`,
    confirm: true,
    open: { letters, repeats },
  };
};

const sayPlain = (speak: string): LetterTurnOutcome => ({
  kind: 'say',
  speak,
  toolNext: speak,
  confirm: false,
  open: undefined,
});

const isRight = (spec: MissingLetters, letters: string): boolean => {
  const sets = setsOf(spec);
  const low = letters.toLowerCase();
  return sets.plainRight.has(low) || sets.missingLetters.has(low);
};

const onYes = (
  spec: MissingLetters,
  open: LetterOpen | undefined,
  channel: LetterChannel,
  lastLine: string,
  letters?: string,
): LetterTurnOutcome => {
  if (letters && (!open || letters !== open.letters)) return onLetters(spec, open, letters);
  if (!open) return sayPlain(whichPrompt(spec));
  if (channel === 'tool' || !askedExact(lastLine, open.letters)) return ask(open.letters, open.repeats);
  if (isRight(spec, open.letters)) return { kind: 'save-right', answer: open.letters, open: undefined };
  return { kind: 'save-wrong', confirmed: makeConfirmed(open.letters), open: undefined };
};

const onNo = (spec: MissingLetters, open: LetterOpen | undefined, letters?: string): LetterTurnOutcome => {
  if (!letters) return sayPlain(open ? noPrompt(spec) : whichPrompt(spec));
  if (!open || letters !== open.letters) return ask(letters, 0);
  return sayPlain(noPrompt(spec));
};

const onAskingLetters = (spec: MissingLetters, open: LetterOpen | undefined, letters: string): LetterTurnOutcome => {
  if (!open) return ask(letters, 0);
  if (letters === open.letters) return ask(open.letters, open.repeats);
  if (letters !== 'o' && setsOf(spec).missingLetters.has(letters.toLowerCase())) return ask(letters, 0);
  return sayPlain(whichPrompt(spec));
};

const onLetters = (
  spec: MissingLetters,
  open: LetterOpen | undefined,
  letters: string,
  asking?: boolean,
): LetterTurnOutcome => {
  if (asking) return onAskingLetters(spec, open, letters);
  if (!open || letters !== open.letters) return ask(letters, 0);
  if (isRight(spec, letters)) return { kind: 'save-right', answer: letters, open: undefined };
  if (open.repeats >= 1) return sayPlain(whichPrompt(spec));
  return ask(letters, open.repeats + 1);
};

type TurnInput = {
  blank: MissingLetters;
  open: LetterOpen | undefined;
  reply: BlankReply;
  channel: LetterChannel;
  lastLine?: string;
};

/** One turn on a missing-letter blank: pure transition from (open question, reply, channel, lastLine) to outcome. */
export const letterTurn = ({ blank, open, reply, channel, lastLine = '' }: TurnInput): LetterTurnOutcome => {
  if (reply.kind === 'skip' || reply.kind === 'repeat' || reply.kind === 'help') {
    return { kind: 'pass', reason: reply.kind, open: undefined };
  }
  if (reply.kind === 'right') return { kind: 'save-right', answer: reply.answer, open: undefined };
  if (reply.kind === 'yes') return onYes(blank, open, channel, lastLine, reply.letters);
  if (reply.kind === 'no') return onNo(blank, open, reply.letters);
  if (reply.kind === 'letters') return onLetters(blank, open, reply.letters, reply.asking);
  if (reply.kind === 'asking') return open ? ask(open.letters, open.repeats) : sayPlain(whichPrompt(blank));
  return sayPlain(whichPrompt(blank));
};
