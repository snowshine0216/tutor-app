// T112: small adapter connecting readingKit to the pure letterTurn transition table.
import { readBlankReply, type BlankReply, type MissingLetters, type ReadingVerdict, type Subject } from '@tutor/shared';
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
  sentence: q.sentence,
  answer: blank.answer,
  accepted: blank.accepted,
  readings: blank.readings,
});

const applyOpen = (opens: Map<number, LetterOpen>, n: number, open: LetterOpen | undefined) => {
  if (open) opens.set(n, open);
  else opens.delete(n);
};

const runReply = (
  opens: Map<number, LetterOpen>,
  q: KeyedQuestion,
  blank: MissingLetters,
  reply: BlankReply,
  channel: 'spoken' | 'tool',
) => {
  const out = letterTurn({ blank, open: opens.get(q.n), reply, channel });
  applyOpen(opens, q.n, out.open);
  return out;
};

const save = (
  d: Pick<LetterSessionDeps, 'save' | 'recordPhase'>,
  q: KeyedQuestion,
  v: ReadingVerdict,
  confirmed?: Confirmed,
) => {
  d.save(q, v, confirmed);
  d.recordPhase(q, v);
};

const handleLetterReply = (
  d: LetterSessionDeps,
  q: KeyedQuestion,
  blank: MissingLetters,
  reply: BlankReply,
  said: string,
): ReplyResult => {
  const out = runReply(d.opens, q, blank, reply, 'spoken');
  if (out.kind === 'save-right' || out.kind === 'save-wrong') {
    const v: ReadingVerdict = out.kind === 'save-right'
      ? { answer: out.answer, right: true, correct: blank.answer }
      : { answer: out.confirmed.answer, right: false, correct: blank.answer };
    save(d, q, v, out.kind === 'save-wrong' ? out.confirmed : undefined);
    return { kind: 'reply', speak: d.directReply(q, v, d.hasNext(q.n)) };
  }
  if (out.kind === 'say') return { kind: 'reply', speak: out.speak };
  if (out.reason === 'repeat') return { kind: 'reply', speak: d.reread(q) };
  if (out.reason === 'skip') {
    const moved = d.skip(q, said);
    if (moved) return { kind: 'advance', ...moved };
    const last = d.subject === 'english' ? 'That was the last question!' : '这已经是最后一题啦！';
    return { kind: 'reply', speak: last };
  }
  return { kind: 'help' };
};

const isActivePhase = (phase: string, reply: BlankReply): boolean =>
  phase !== 'awaiting_next' && phase !== 'finished' && phase !== 'awaiting_teaching' && reply.kind !== 'help';

export const tryLetterTurn = (
  d: LetterSessionDeps,
  q: KeyedQuestion,
  blank: MissingLetters,
  phase: string,
  said: string,
): Exclude<ReplyResult, { kind: 'help' }> | undefined => {
  const reply = readBlankReply(blankInfoOf(q, blank), said);
  const hasLetterYn = (reply.kind === 'no' || reply.kind === 'yes') && Boolean(reply.letters);
  const active = Boolean(d.opens.get(q.n))
    || reply.kind === 'right'
    || reply.kind === 'letters'
    || hasLetterYn
    || isActivePhase(phase, reply);
  if (!active) return undefined;
  const out = handleLetterReply(d, q, blank, reply, said);
  return out.kind === 'help' ? undefined : out;
};

export const handleLetterSpoken = (
  d: LetterSessionDeps,
  q: KeyedQuestion,
  blank: MissingLetters,
  said: string,
): ReplyResult => handleLetterReply(d, q, blank, readBlankReply(blankInfoOf(q, blank), said), said);

export const handleLetterTool = (
  d: LetterSessionDeps,
  q: KeyedQuestion,
  blank: MissingLetters,
  said: string,
  notChecked: string,
) => {
  const reply = readBlankReply(blankInfoOf(q, blank), said, true);
  const out = runReply(d.opens, q, blank, reply, 'tool');
  if (out.kind === 'pass') {
    const next = out.reason === 'help'
      ? '她在提问，不是在作答。不要判对错，也不要泄露答案，先回答她的问题再请她试着作答。'
      : '她不是在回答这道题，不要判错也不要泄露答案。';
    return { checked: false, not_an_answer: true, n: q.n, next };
  }
  if (out.kind === 'say') {
    return { checked: false, n: q.n, ...(out.confirm ? { confirm: true } : {}), next: out.toolNext };
  }
  if (out.kind === 'save-wrong') return { checked: false, n: q.n, next: notChecked };
  const verdict: ReadingVerdict = { answer: out.answer, right: true, correct: blank.answer };
  save(d, q, verdict);
  return {
    checked: true, n: q.n, right: true,
    her_answer: verdict.answer, correct_answer: verdict.correct, options: q.options,
    next: d.verdictNext(q, verdict, d.hasNext(q.n)),
  };
};

export const handleLetterAdvance = (
  d: LetterSessionDeps,
  q: KeyedQuestion,
  blank: MissingLetters,
  prefix: string,
): ReadingVerdict | undefined => {
  const reply = readBlankReply(blankInfoOf(q, blank), prefix);
  const out = letterTurn({ blank, open: d.opens.get(q.n), reply, channel: 'spoken' });
  if (out.kind !== 'save-right') return undefined;
  d.opens.delete(q.n);
  const verdict: ReadingVerdict = { answer: out.answer, right: true, correct: blank.answer };
  d.save(q, verdict);
  return verdict;
};
