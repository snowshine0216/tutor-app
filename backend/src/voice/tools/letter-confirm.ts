// The confirm step of a 拍照读题 turn: what the tutor asks and what a reply to that question does.
import { assessReadingAnswer, asWholeRun, cleanReply, hesitates, hyphenSpaced, judgeReading, letterBlank, namedLetters, readAsMain, shortNamed, spells, spokenWords, TRAILING_NAV, whichLetters, type KeyedReading, type ReadingAnswerAssessment, type Subject } from '@tutor/shared';
import { asksForHelp, letterReply } from './letter-reply';
import { AFFIRMATION, DECLINE, REREAD } from './reading-action';

export type ConfirmReason = 'ambiguous' | 'negated' | 'uncertain' | 'letter';

type Pending = { pendingCandidate?: string; pendingReason?: ConfirmReason };
type ConfirmStep =
  | { kind: 'grade'; answer: string }
  | { kind: 'say'; speak: string; pending?: string }
  | { kind: 'skip' | 'pass' };

export const confirmReason = (a: { reason: Exclude<ConfirmReason, 'letter'>; letter?: boolean }): ConfirmReason =>
  a.letter ? 'letter' : a.reason;

const spelled = (letters: string) => [...letters.toUpperCase()].join(', ');

// The wording never depends on the key, so the question cannot hint at the answer.
const letterPrompt = (subject: Subject, letters: string): string => subject === 'english'
  ? `Do you mean the letter${letters.length > 1 ? 's' : ''} "${spelled(letters)}"?`
  : `你是说字母“${spelled(letters)}”吗？`;

export const confirmPrompt = (subject: Subject, candidate: string, reason: ConfirmReason = 'uncertain'): string => {
  if (reason === 'ambiguous') {
    return subject === 'english'
      ? 'You mentioned more than one answer—which single one do you choose?'
      : '你说了不止一个答案，你最终选哪一个呢？';
  }
  if (reason === 'letter') return letterPrompt(subject, candidate);
  return subject === 'english'
    ? `Did you say "${candidate}"? Please tell me your answer clearly.`
    : `你是说“${candidate}”吗？再告诉我一次你的答案好吗？`;
};

/** What the voice model is told after check_answer could not take her words as they are. */
export const confirmNext = (subject: Subject, candidate: string, reason: ConfirmReason): string => {
  if (reason === 'ambiguous') return '她说了不止一个答案，请她先选定一个再说，不要判对错也不要说答案。';
  const ask = reason === 'letter'
    ? `先确认她是不是想说字母“${spelled(candidate)}”（问：${letterPrompt(subject, candidate)}）`
    : `先确认她是不是想说“${candidate}”`;
  return `${ask}，不要判错也不要说答案。`;
};

const REOPENED = 'Okay, what is your answer?';
const reopen = (subject: Subject, speak?: string): ConfirmStep =>
  ({ kind: 'say', speak: speak ?? (subject === 'english' ? REOPENED : '好的，那你的答案是什么？') });

const ask = (subject: Subject, candidate: string, reason: ConfirmReason): ConfirmStep =>
  ({ kind: 'say', pending: candidate, speak: confirmPrompt(subject, candidate, reason) });

const letterStep = (q: KeyedReading, subject: Subject, said: string, pending: string): ConfirmStep => {
  const reply = letterReply(q, said, pending);
  if (reply.kind === 'confirm') return { kind: 'grade', answer: pending };
  if (reply.kind === 'answer') return { kind: 'grade', answer: reply.letter };
  if (reply.kind === 'ask') return ask(subject, reply.letter, 'letter');
  if (reply.kind === 'again') return ask(subject, pending, 'letter');
  return reply.kind === 'reopen' ? reopen(subject, reply.speak) : { kind: reply.kind };
};

// "yes?" or "嗯？" asks; it does not agree.
const ASKING_YES = /^(?:yes|yeah|yea|yep|yup|ya|ok|okay|sure|嗯+|对|对吗|是|是吗|好|好吗)\s*[?？]+$/i;
const askedBack = (q: KeyedReading, said: string) => Boolean(letterBlank(q)) && ASKING_YES.test(said.trim());

// Beside a hesitation nothing is a yes or a wrong grade: ask. Only a right answer she named is still graded.
const hedged = (q: KeyedReading, subject: Subject, heard: string, step: ConfirmStep, pending: Pending): ConfirmStep => {
  const spec = letterBlank(q);
  if (step.kind !== 'grade' || !spec || !hesitates(heard, spec)) return step;
  const letters = step.answer.toLowerCase();
  const named = namedLetters(cleanReply(q, heard), spec)?.letter === letters || spells(spec, hyphenSpaced(q, heard), letters);
  if (named && judgeReading(q, step.answer)?.right) return step;
  const yes = step.answer === pending.pendingCandidate;
  return ask(subject, step.answer.toLowerCase(), yes ? pending.pendingReason ?? 'uncertain' : 'letter');
};

const stepFor = (q: KeyedReading, subject: Subject, heard: string, pending: Pending): ConfirmStep => {
  const said = cleanReply(q, heard);
  const { pendingCandidate: candidate = '', pendingReason: reason } = pending;
  if (askedBack(q, said)) return ask(subject, candidate, reason ?? 'uncertain');
  if (reason === 'letter') return letterStep(q, subject, said, candidate);
  if (AFFIRMATION.test(said)) return reason === 'ambiguous' ? ask(subject, candidate, reason) : { kind: 'grade', answer: candidate };
  return DECLINE.test(said) ? reopen(subject) : { kind: 'pass' };
};

// New wrong letters that a first reply would not grade or ask about: she is asked which letters are missing (T113).
const newlyWrong = (q: KeyedReading, said: string, letters: string | undefined, pending: string | undefined) => Boolean(letters) && letters !== pending
  && !judgeReading(q, letters!)?.right && (shortNamed(said) || /^(?:none|retry)$/.test(asWholeRun(q, said)?.kind ?? ''));

/** Her reply to an open confirm question: grade, say something, move on, or treat it as any other turn. */
export const confirmStep = (q: KeyedReading, subject: Subject, heard: string, pending: Pending): ConfirmStep => {
  const step = hedged(q, subject, heard, stepFor(q, subject, heard, pending), pending);
  const letters = step.kind === 'grade' ? step.answer : step.kind === 'say' ? step.pending : undefined;
  return newlyWrong(q, heard, letters, pending.pendingCandidate) ? reopen(subject, whichLetters(q.answerSpec).prompt) : step;
};

/** A check_answer "no" refuses whatever is being asked about in a missing-letter blank. */
export const toolRefuses = (q: KeyedReading, said: string) => Boolean(letterBlank(q)) && DECLINE.test(cleanReply(q, said));

const I_MEAN = /\bi meant?\b/gi;

/** "I mean P" to an open question corrects herself; it is not a question about meaning. */
export const toolCorrects = (q: KeyedReading, said: string) => Boolean(letterBlank(q)) && said.search(I_MEAN) >= 0 && !asksForHelp(q, said);

// What a tool call does with a reply that is not about the open letter: record it if right, ask if that is all it
// does, and otherwise close the question, as speech does, so a later yes saves nothing.
const passed = (q: KeyedReading, said: string): ReadingAnswerAssessment => {
  const a = assessReadingAnswer(q, toolCorrects(q, said) ? said.replace(I_MEAN, ' ').trim() : said);
  if (a.kind === 'verdict' || a.kind === 'confirm') return a;
  const before = assessReadingAnswer(q, said.replace(TRAILING_NAV, '')); // "C, A, T，下一题" is asked about, as before T113
  return before.kind === 'confirm' ? before : whichLetters(q.answerSpec);
};

/** check_answer while the letter question is open: a tool call is not her yes, so it asks again unless it may pass.
 *  A refusal closes the question; a new right answer is recorded; other new letters replace the ones asked about. */
export const heldLetter = (q: KeyedReading, heard: string, { pendingCandidate: candidate, pendingReason }: Pending) => {
  const said = cleanReply(q, heard);
  if (!candidate) return undefined;
  // A word was asked back: only her "I mean ..." needs help here, to be read as an answer.
  if (pendingReason !== 'letter') return toolCorrects(q, said) ? assessReadingAnswer(q, said.replace(I_MEAN, ' ').trim()) : undefined;
  const reply = letterReply(q, said, candidate);
  if ((reply.kind === 'answer' || reply.kind === 'ask') && newlyWrong(q, said, reply.letter, candidate)) return whichLetters(q.answerSpec);
  if (reply.kind === 'answer' && spokenWords(said) === reply.letter) return undefined; // her bare new letter
  const other = reply.kind === 'pass' ? passed(q, said) : undefined;
  // A question about words the key accepts is hers to answer, so it replaces the letter.
  if (other && (other.kind !== 'confirm' || judgeReading(q, other.candidate)?.right)) return other;
  if (reply.kind === 'reopen') return { kind: 'retry' as const, prompt: reply.speak ?? REOPENED };
  const verdict = reply.kind === 'answer' ? judgeReading(q, reply.letter) : null;
  if (verdict?.right) return { kind: 'verdict' as const, verdict };
  const letters = reply.kind === 'answer' || reply.kind === 'ask' ? reply.letter : candidate;
  return { kind: 'confirm' as const, candidate: letters, reason: 'uncertain' as const, letter: true };
};

// What main records as right: at once, or asked back and then accepted.
const mainTakes = (q: KeyedReading, said: string) => {
  const a = readAsMain(q, said);
  if (a.kind === 'verdict') return a.verdict.right;
  return a.kind === 'confirm' && a.reason !== 'ambiguous' && Boolean(judgeReading(q, a.candidate)?.right);
};

// A reply to a missing-letter blank that main takes as her answer, also before "next". One of `commands` stays that.
const answersBlank = (q: KeyedReading, said: string, commands: readonly RegExp[]) => Boolean(letterBlank(q))
  && !commands.some((re) => re.test(said)) && [said, said.replace(TRAILING_NAV, '')].some((t) => mainTakes(q, t));

// The same letters, spelled out or read the same way as before, would only bring the same question again.
const saidAgain = (q: KeyedReading, said: string, pending: string) => {
  const a = assessReadingAnswer(q, said);
  return spells(letterBlank(q), said, pending) || (a.kind === 'confirm' && Boolean(a.letter) && a.candidate === pending);
};

/** Whether an open letter question gives way to this reply: it is her answer, or she asks to hear the question again.
 *  The letters just asked about, said again, are a yes to it and not a new answer. */
export const yieldsLetter = (q: KeyedReading, { pendingReason, pendingCandidate = '' }: Pending, said: string, commands: readonly RegExp[]) =>
  pendingReason === 'letter'
  && (REREAD.test(said) || (!saidAgain(q, said, pendingCandidate) && answersBlank(q, said, commands)));
