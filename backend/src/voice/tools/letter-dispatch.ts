// T112: small adapter connecting readingKit to the pure letterTurn transition table.
import { letterBlank, readBlankReply, type BlankReply, type MissingLetters, type ReadingVerdict, type Subject } from '@tutor/shared';
import type { KeyedQuestion } from '../../brain/reading';
import { letterTurn, type Confirmed, type LetterOpen } from './letter-turn';

type SaveFn = (q: KeyedQuestion, verdict: ReadingVerdict, confirmed?: Confirmed) => void;
type RecordPhaseFn = (q: KeyedQuestion, verdict: ReadingVerdict) => void;
type ReplyResult =
  | { kind: 'reply'; speak: string }
  | { kind: 'advance'; nextN: number; speak: string }
  | { kind: 'help' };

export type LetterSessionDeps = {
  subject: Subject;
  opens: Map<number, LetterOpen>;
  save: SaveFn;
  recordPhase: RecordPhaseFn;
  hasNext: (n: number) => boolean;
  directReply: (q: KeyedQuestion, v: ReadingVerdict, hasNext: boolean) => string;
  reread: (q: KeyedQuestion) => string;
  skip: (q: KeyedQuestion, said: string) => { nextN: number; speak: string } | undefined;
  verdictNext: (q: KeyedQuestion, v: ReadingVerdict, hasNext: boolean) => string;
};

const blankInfoOf = (q: KeyedQuestion, blank: MissingLetters) => ({
  sentence: q.sentence, answer: blank.answer, accepted: blank.accepted, readings: blank.readings,
});

const applyOpen = (opens: Map<number, LetterOpen>, n: number, open: LetterOpen | undefined) => {
  if (open) opens.set(n, open);
  else opens.delete(n);
};

const runReply = (
  opens: Map<number, LetterOpen>, q: KeyedQuestion, blank: MissingLetters,
  reply: BlankReply, channel: 'spoken' | 'tool', lastLine = '',
) => {
  const out = letterTurn({ blank, open: opens.get(q.n), reply, channel, lastLine });
  applyOpen(opens, q.n, out.open);
  return out;
};

const saveAndRecord = (d: Pick<LetterSessionDeps, 'save' | 'recordPhase'>, q: KeyedQuestion, v: ReadingVerdict, confirmed?: Confirmed) => {
  d.save(q, v, confirmed);
  d.recordPhase(q, v);
};

const handleLetterReply = (
  d: LetterSessionDeps, q: KeyedQuestion, blank: MissingLetters, reply: BlankReply, said: string, lastLine = '',
): ReplyResult => {
  const out = runReply(d.opens, q, blank, reply, 'spoken', lastLine);
  if (out.kind === 'save-right' || out.kind === 'save-wrong') {
    const v: ReadingVerdict = out.kind === 'save-right'
      ? { answer: out.answer, right: true, correct: blank.answer }
      : { answer: out.confirmed.answer, right: false, correct: blank.answer };
    saveAndRecord(d, q, v, out.kind === 'save-wrong' ? out.confirmed : undefined);
    return { kind: 'reply', speak: d.directReply(q, v, d.hasNext(q.n)) };
  }
  if (out.kind === 'say') return { kind: 'reply', speak: out.speak };
  if (out.reason === 'repeat') return { kind: 'reply', speak: d.reread(q) };
  if (out.reason === 'skip') {
    const moved = d.skip(q, said);
    if (moved) return { kind: 'advance', ...moved };
    return { kind: 'reply', speak: d.subject === 'english' ? 'That was the last question!' : '这已经是最后一题啦！' };
  }
  return { kind: 'help' };
};

const isActivePhase = (phase: string, reply: BlankReply): boolean =>
  phase !== 'awaiting_next' && phase !== 'finished' && phase !== 'awaiting_teaching' && reply.kind !== 'help';

const tryLetterTurn = (
  d: LetterSessionDeps, q: KeyedQuestion, blank: MissingLetters, phase: string, said: string, lastLine: string,
): Exclude<ReplyResult, { kind: 'help' }> | undefined => {
  const reply = readBlankReply(blankInfoOf(q, blank), said);
  const hasLetterYn = (reply.kind === 'no' || reply.kind === 'yes') && Boolean(reply.letters);
  const active = Boolean(d.opens.get(q.n)) || reply.kind === 'right' || reply.kind === 'letters' || hasLetterYn || isActivePhase(phase, reply);
  if (!active) return undefined;
  const out = handleLetterReply(d, q, blank, reply, said, lastLine);
  return out.kind === 'help' ? undefined : out;
};

export const handleLetterSpoken = (
  d: LetterSessionDeps, q: KeyedQuestion, blank: MissingLetters, said: string, lastLine = '',
): ReplyResult => handleLetterReply(d, q, blank, readBlankReply(blankInfoOf(q, blank), said), said, lastLine);

const toolPassOutput = (n: number, reason: 'skip' | 'repeat' | 'help') => ({
  checked: false, not_an_answer: true, n,
  next: reason === 'help'
    ? '她在提问，不是在作答。不要判对错，也不要泄露答案，先回答她的问题再请她试着作答。'
    : '她不是在回答这道题，不要判错也不要泄露答案。',
});

const toolRightOutput = (d: LetterSessionDeps, q: KeyedQuestion, blank: MissingLetters, answer: string) => {
  const verdict: ReadingVerdict = { answer, right: true, correct: blank.answer };
  saveAndRecord(d, q, verdict);
  return {
    checked: true, n: q.n, right: true, her_answer: verdict.answer, correct_answer: verdict.correct, options: q.options,
    next: d.verdictNext(q, verdict, d.hasNext(q.n)),
  };
};

const handleLetterTool = (d: LetterSessionDeps, q: KeyedQuestion, blank: MissingLetters, said: string, notChecked: string) => {
  const reply = readBlankReply(blankInfoOf(q, blank), said, true);
  const out = runReply(d.opens, q, blank, reply, 'tool');
  if (out.kind === 'pass') return toolPassOutput(q.n, out.reason);
  if (out.kind === 'say') return { checked: false, n: q.n, ...(out.confirm ? { confirm: true } : {}), next: out.toolNext };
  if (out.kind === 'save-wrong') return { checked: false, n: q.n, next: notChecked };
  return toolRightOutput(d, q, blank, out.answer);
};

export const letterCheck = (d: LetterSessionDeps, q: KeyedQuestion, said: string, notChecked: string) => {
  const blank = letterBlank(q);
  return blank ? handleLetterTool(d, q, blank, said, notChecked) : undefined;
};

const handleLetterAdvance = (d: LetterSessionDeps, q: KeyedQuestion, blank: MissingLetters, prefix: string): ReadingVerdict | undefined => {
  const reply = readBlankReply(blankInfoOf(q, blank), prefix);
  const out = letterTurn({ blank, open: d.opens.get(q.n), reply, channel: 'spoken' });
  if (out.kind !== 'save-right') return undefined;
  d.opens.delete(q.n);
  const verdict: ReadingVerdict = { answer: out.answer, right: true, correct: blank.answer };
  d.save(q, verdict);
  return verdict;
};

export const letterAdvance = (
  d: LetterSessionDeps, q: KeyedQuestion, prefix: string,
  move: () => { nextN: number; speak: string }, praise: (v: ReadingVerdict) => string,
): { handled: false } | { handled: true; result: { nextN: number; speak: string } | undefined } => {
  const blank = letterBlank(q);
  if (!blank) return { handled: false };
  const verdict = handleLetterAdvance(d, q, blank, prefix);
  if (!verdict) return { handled: true, result: undefined };
  const moved = move();
  return { handled: true, result: { ...moved, speak: `${praise(verdict)} ${moved.speak}` } };
};

export const letterResolve = (
  d: LetterSessionDeps, q: KeyedQuestion, phase: string, trimmed: string, hasTrailingSkip: boolean,
  advance: () => { nextN: number; speak: string } | undefined, lastLine = '',
): Exclude<ReplyResult, { kind: 'help' }> | undefined => {
  const blank = letterBlank(q);
  if (!blank) return undefined;
  const adv = hasTrailingSkip ? advance() : undefined;
  return adv ? { kind: 'advance', ...adv } : tryLetterTurn(d, q, blank, phase, trimmed, lastLine);
};
