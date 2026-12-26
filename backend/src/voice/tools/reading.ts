// D69: the voice tools and turn controller of a 拍照读题 session.
// One pure answer checker, one question order, and one turn state machine govern speech, tools and navigation.
import { mathVoice } from '../../brain/math-reading';
import { conciseDirectReply, meaningGuide, nextToolPrompt, runVideoTool, shortPraise, spokenNextLine } from './reading-replies';
export { spokenNextLine };
import { AFFIRMATION as PURE_YES, DECLINE as PURE_NO, REREAD, CLEAR_SKIP } from './reading-action';
import { confirmNext, confirmPrompt, confirmStep, type ConfirmReason } from './letter-confirm';
import { isConfirmed, type Confirmed, type LetterState } from './letter-turn';
import { handleLetterSpoken, letterAdvance, letterCheck, letterResolve, type LetterSessionDeps } from './letter-dispatch';
import { z } from 'zod';
import { answerAfterPrompt, assessReadingAnswer, extractMeaningWord, extractPronounceWord, isHelpQuestion, isMainMissingQuestion, judgeReading, letterBlank, norm, optionIndex, rightReading, type ReadingVerdict } from '@tutor/shared';
import type { ToolCall, ToolSpec } from '../seeduplex/events';
import type { KeyedLesson, KeyedQuestion } from '../../brain/reading';
import { questionAt, verdictRule } from '../../brain/reading-turn-rules';
import { batchAdvance, nextQuestionOf, normalizedOrder } from './reading-navigation';
import { needsHelp } from '../../brain/reading-intent';
import { isMethodQuestion } from '../../brain/note-intent';
import { MAKE_VIDEO } from './specs';
import { GET_METHOD_READING, runReadingMethod, STALE_FOCUS_NEXT, withReadingWrongNotes } from './reading-method';
import { toToolOutput, withPlain, type NoteLookup } from './get-method';
import type { ToolOutput } from './runner';
import type { VideoTask } from '../../video/happywan';

export const CHECK_ANSWER: ToolSpec = {
  name: 'check_answer',
  description: '拍照读题：她直接说出某道题的答案或选项（如只说 "Yes, I am"、"uncle"、"in"、"p"、"Do"、"Orange"、"Sure, here you are"，就算没说“对吗”），或者问“我选的对吗”“is it grandfather?”时必须立即调用。代码按答案核对，返回对错、正确答案和怎么讲。她问意思、怎么读、怎么做时不要调用：那是提问。',
  parameters: {
    type: 'object', required: ['n', 'answer'],
    properties: {
      n: { type: 'integer', description: '第几道：lesson.questions 里的 n，不是 label（纸上的题号）' },
      answer: { type: 'string', description: '她的答案：她说的那个选项、数字或词' },
    },
  },
};

export const NEXT_QUESTION: ToolSpec = {
  name: 'next_question',
  description: '拍照读题自动模式：刚问完“要做下一题吗？”或“Shall we do the next one?”且孩子回答“好/要/Yes/OK”时调用，把屏幕切到下一题并返回下一题原文。孩子正在回答当前题的选项（例如 "Yes, I am"）时绝不要调用。',
  parameters: { type: 'object', properties: {} },
};

const args = z.object({
  n: z.coerce.number().int().optional().catch(undefined),
  answer: z.union([z.string(), z.number()]).transform(String).catch(''),
});
const NOT_CHECKED = '这道题代码不核对（填空、连线、一题好几处要答），或者没听清她的答案。不要说对或错：用一两句短话问问她是怎么想的，请她自己再检查一遍；没听清就请她再说一次。'; // D71

export type OnReadingAnswer = (n: number, answer: string, verdict: ReadingVerdict) => void;
type OnReadingHelp = (n: number, text: string) => void;
export type ReadingKitOptions = {
  onAnswer?: OnReadingAnswer;
  onHelp?: OnReadingHelp;
  onAdvance?: (n: number) => void;
  video?: (topic: string) => Promise<VideoTask>;
  show?: (m: object) => void;
  autoNext?: boolean;
  order?: readonly number[];
  focus?: () => number | undefined;
  notes?: NoteLookup;
};

type TurnPhase = 'awaiting_answer' | 'awaiting_teaching' | 'awaiting_next' | 'awaiting_retry' | 'awaiting_confirm' | 'finished';
type TurnState = { phase: TurnPhase; hasMoreTeaching: boolean; pendingCandidate?: string; pendingReason?: ConfirmReason };
type TurnOutcome = { kind: 'advance'; nextN: number; speak: string } | { kind: 'reply'; speak: string } | { kind: 'ignore' } | { kind: 'continue' };
type PromptRecord = { n: number; kind: 'next' | 'understand_done' | 'retry' };

const ASKED_NEXT = /shall we (?:do|go to) the next|try another one|next one\??\s*$|要做下一题|下一题吗/i;
const ASKED_UNDERSTAND = /do you understand\??\s*$|明白了吗[？?]?\s*$|听懂了吗[？?]?\s*$|懂了吗[？?]?\s*$/i;
const ASKED_RETRY = /再试一次|try again|想试着答|want to try(?: answering)?/i;
const VERDICT_EXPLAINED = /\b(?:is right|right answer|correct answer|great job|not quite|doesn't fit)\b|答对了|正确答案|还不太对/i;
const TRAILING_NEXT = /(?:[，,\s]+|\b)(?:下一题|跳过|next one|next)[.!。！？\s]*$/i;

const normalizeOpts = (o?: OnReadingAnswer | ReadingKitOptions): ReadingKitOptions =>
  (typeof o === 'function' ? { onAnswer: o } : (o ?? {}));

const specsFor = (opts: ReadingKitOptions): ToolSpec[] =>
  [CHECK_ANSWER, GET_METHOD_READING, ...(opts.autoNext ? [NEXT_QUESTION] : []), ...(opts.video ? [MAKE_VIDEO] : [])];

const isHelpArgs = (q: KeyedQuestion, answer: string): boolean => {
  const isExactOption = q.options.length > 0 && optionIndex(answer, q.options) >= 0;
  return !isExactOption && (isHelpQuestion(answerAfterPrompt(q, answer)) || needsHelp(answer) || Boolean(extractMeaningWord(answer) || extractPronounceWord(answer)));
};
// A wrong method question is a question, unless she named a printed option.
const hidesWrongMethod = (q: KeyedQuestion, text: string, right: boolean): boolean => !right && optionIndex(text, q.options) < 0 && isMethodQuestion(text);
const ASKED_NOT_ANSWER = '她在提问，不是在作答。不要判对错，也不要泄露答案，先回答她的问题再请她试着作答。';

const isNotAnAnswer = (phase: TurnPhase, answer: string, accepts: boolean): boolean => {
  const promptResponse = (phase === 'awaiting_retry' || phase === 'awaiting_teaching') && (PURE_YES.test(answer) || PURE_NO.test(answer));
  return promptResponse || REREAD.test(answer) || (!accepts && (CLEAR_SKIP.test(answer) || PURE_YES.test(answer) || PURE_NO.test(answer)));
};

const retryReply = (english: boolean, yes: boolean): string => (yes
  ? (english ? 'Great, try again! What is your answer?' : '好呀，再算算看，你觉得是多少？')
  : (english ? 'Okay, ask me for a hint whenever you want.' : '没关系，需要提示随时告诉我。'));

const acceptsActionAnswer = (q: KeyedQuestion, text: string): boolean =>
  optionIndex(text, q.options) >= 0 || (q.answerSpec?.kind === 'english-fill'
    && q.answerSpec.accepted.some((answer) => norm(answer) === norm(text)));

const saveCheckedAnswer = (opts: ReadingKitOptions, q: KeyedQuestion, verdict: ReadingVerdict, confirmed?: Confirmed) => {
  if (!verdict.right && letterBlank(q) && (!isConfirmed(confirmed) || confirmed.answer !== verdict.answer)) {
    throw new Error(`Unconfirmed wrong answer on letter blank ${q.n}`);
  }
  opts.onAnswer?.(q.n, verdict.answer, verdict);
};

export const readingKit = (lesson: KeyedLesson, optsOrAnswer?: OnReadingAnswer | ReadingKitOptions) => {
  const opts = normalizeOpts(optsOrAnswer);
  const order = normalizedOrder(lesson, opts.order);
  let autoNext = Boolean(opts.autoNext);
  const states = new Map<number, TurnState>();
  const letterOpens = new Map<number, LetterState>();
  let lastPrompt: PromptRecord | undefined;
  let lastLine = '';
  let recentAdvance: { to: number; normText: string } | undefined;
  const getState = (n: number): TurnState => states.get(n) ?? { phase: 'awaiting_answer', hasMoreTeaching: false };
  const setState = (n: number, state: TurnState) => { states.set(n, state); };
  const resetQuestion = (n: number) => {
    setState(n, { phase: 'awaiting_answer', hasMoreTeaching: false });
    letterOpens.delete(n);
    lastPrompt = undefined;
    lastLine = '';
    recentAdvance = undefined;
  };

  let focusRevision = 0;
  const changeFocus = (n: number) => { focusRevision += 1; resetQuestion(n); };

  const saveAnswer = (q: KeyedQuestion, verdict: ReadingVerdict, confirmed?: Confirmed) =>
    saveCheckedAnswer(opts, q, verdict, confirmed);

  const specs = specsFor(opts);

  const hasNextAfter = (n: number): boolean => Boolean(nextQuestionOf(lesson, order, n));

  const recordVerdictPhase = (q: KeyedQuestion, verdict: ReadingVerdict) => {
    const hasNext = hasNextAfter(q.n);
    if (verdict.right) {
      setState(q.n, { phase: hasNext ? 'awaiting_next' : 'finished', hasMoreTeaching: false });
      lastPrompt = hasNext ? { n: q.n, kind: 'next' } : undefined;
      return;
    }
    if (lesson.subject === 'math') {
      setState(q.n, { phase: 'awaiting_retry', hasMoreTeaching: false });
      lastPrompt = { n: q.n, kind: 'retry' };
      return;
    }
    if (q.options.length > 0) {
      setState(q.n, { phase: 'awaiting_teaching', hasMoreTeaching: true });
      lastPrompt = undefined;
      return;
    }
    setState(q.n, { phase: hasNext ? 'awaiting_next' : 'finished', hasMoreTeaching: false });
    lastPrompt = hasNext ? { n: q.n, kind: 'next' } : undefined;
  };

  const checkAnswer = (raw: Record<string, unknown>) => {
    const a = args.parse(raw);
    const activeFocus = opts.focus?.();
    if (activeFocus !== undefined && (a.n === undefined ? lesson.questions.length > 1 : a.n !== activeFocus)) {
      return { checked: false, stale: true, n: activeFocus, next: STALE_FOCUS_NEXT };
    }
    const q = questionAt(lesson, a.n ?? activeFocus);
    const curState = getState(q.n);
    if (curState.phase === 'awaiting_next' || curState.phase === 'finished') {
      letterOpens.delete(q.n);
      return {
        checked: false, not_an_answer: true, n: q.n,
        next: '这道题已经核对完成啦，不要再重复判分。',
      };
    }
    const letterRes = letterCheck(letterDeps, q, a.answer, NOT_CHECKED, lastLine);
    if (letterRes) return letterRes;
    if (isHelpArgs(q, a.answer)) return { checked: false, not_an_answer: true, n: q.n, next: ASKED_NOT_ANSWER };
    if (isNotAnAnswer(curState.phase, a.answer, acceptsActionAnswer(q, a.answer))) {
      return {
        checked: false, not_an_answer: true, n: q.n,
        next: '她不是在回答这道题，不要判错也不要泄露答案。',
      };
    }
    const assessment = assessReadingAnswer(q, a.answer);
    if (assessment.kind === 'retry') { if (curState.phase === 'awaiting_confirm') resetQuestion(q.n); return { checked: false, n: q.n, next: assessment.prompt }; }
    if (assessment.kind === 'confirm') {
      setState(q.n, { phase: 'awaiting_confirm', hasMoreTeaching: false, pendingCandidate: assessment.candidate, pendingReason: assessment.reason });
      return {
        checked: false, n: q.n, confirm: true,
        next: confirmNext(lesson.subject, assessment.candidate, assessment.reason),
      };
    }
    if (assessment.kind !== 'verdict') return { checked: false, n: q.n, next: NOT_CHECKED };
    const verdict = assessment.verdict;
    if (hidesWrongMethod(q, a.answer, verdict.right)) return { checked: false, not_an_answer: true, n: q.n, next: ASKED_NOT_ANSWER };
    saveAnswer(q, verdict);
    recordVerdictPhase(q, verdict);
    const hasNext = hasNextAfter(q.n);
    return {
      checked: true, n: q.n, right: verdict.right, her_answer: verdict.answer, correct_answer: verdict.correct, options: q.options,
      next: lesson.subject === 'math'
        ? (verdict.right && !hasNext
          ? '只夸她答对了并告诉她这页做完啦，不要再问下一题。'
          : '只说对错，答错请她再试。不说正确答案或方法，明确问怎么做才给下一步提示。')
        : verdictRule(verdict, q.options, lesson.subject === 'english', hasNext),
    };
  };

  const runNext = () => {
    const curN = opts.focus?.() ?? order[0];
    const st = getState(curN);
    const canAdvance = st.phase === 'awaiting_next'
      || (lastPrompt?.n === curN && (lastPrompt.kind === 'next' || (lastPrompt.kind === 'understand_done' && !st.hasMoreTeaching)));
    if (!canAdvance) return { moved: false, next: '孩子还没有完成当前这道题，先继续当前这一题。' };
    const nextQ = nextQuestionOf(lesson, order, curN);
    if (!nextQ) {
      if (curN !== undefined) {
        setState(curN, { phase: 'finished', hasMoreTeaching: false });
        lastPrompt = undefined;
      }
      return { moved: false, done: true, next: '已经是最后一题啦！用一句简短的话夸夸她全部做完了。' };
    }
    changeFocus(nextQ.n);
    opts.onAdvance?.(nextQ.n);
    opts.show?.({ type: 'show', view: 'nextQuestion', n: nextQ.n });
    return { moved: true, n: nextQ.n, label: nextQ.label, sentence: nextQ.sentence, options: nextQ.options, next: nextToolPrompt(lesson.subject) };
  };

  const runOne = async (c: ToolCall, hasNext: boolean, advance: () => unknown): Promise<unknown> => {
    if (c.name === 'check_answer') {
      const base = checkAnswer(c.args ?? {});
      const out = await withReadingWrongNotes(lesson, base, opts.focus, hasNext ? undefined : opts.notes);
      return out !== base && 'notes' in out ? withPlain(out, base) : out;
    }
    if (c.name === 'get_method') return runReadingMethod(lesson, c.args, () => opts.focus?.(), hasNext ? undefined : opts.notes);
    if (c.name === 'next_question' && autoNext) return advance();
    if (c.name === 'make_video' && opts.video) return runVideoTool(opts.video, opts.show, c.args);
    return { error: `unknown tool ${c.name}` };
  };

  const mathGuide = lesson.subject === 'math' ? mathVoice(lesson.questions) : undefined;

  const guideFor = (text: string, focus?: number): string | undefined => {
    if (mathGuide) return mathGuide(text, focus);
    return meaningGuide(questionAt(lesson, focus), text);
  };

  // Every move records her words, so a repeated final of the same words is ignored once.
  const moveTo = (nextQ: KeyedQuestion, said: string) => {
    changeFocus(nextQ.n);
    recentAdvance = { to: nextQ.n, normText: norm(said) };
    return { nextN: nextQ.n, speak: spokenNextLine(nextQ, lesson.subject) };
  };

  const letterDeps: LetterSessionDeps = {
    subject: lesson.subject, opens: letterOpens, save: saveAnswer, recordPhase: recordVerdictPhase,
    hasNext: hasNextAfter, directReply: (q, v, hasNext) => conciseDirectReply(lesson, q, v, hasNext),
    reread: (q) => spokenNextLine(q, lesson.subject),
    skip: (q, said) => { const nq = nextQuestionOf(lesson, order, q.n); return nq && moveTo(nq, said); },
    verdictNext: (q, v, hasNext) => verdictRule(v, q.options, lesson.subject === 'english', hasNext),
  };

  const advanceFor = (text: string, focus?: number, _lastBotText = ''): { nextN: number; speak: string } | undefined => {
    const trimmed = text.trim();
    if (!trimmed) return undefined;
    const q = questionAt(lesson, focus);
    const st = getState(q.n);
    const nextQ = nextQuestionOf(lesson, order, q.n);

    // 1. Explicit answer + 下一题 (e.g. "Orange 下一题"): grade first, then advance once (only when a next question exists).
    if (TRAILING_NEXT.test(trimmed) && !CLEAR_SKIP.test(trimmed) && !(PURE_YES.test(trimmed) && st.phase === 'awaiting_next')) {
      if (!nextQ) return undefined;
      const prefix = trimmed.replace(TRAILING_NEXT, '').trim();
      if (prefix && (!rightReading(q, trimmed) || rightReading(q, prefix))) { // "the next" may be her word
        const letterAdv = letterAdvance(letterDeps, q, prefix, () => moveTo(nextQ, trimmed), (v) => shortPraise(lesson, v));
        if (letterAdv.handled) return letterAdv.result;
        const assessment = assessReadingAnswer(q, prefix);
        if (assessment.kind === 'verdict' && !hidesWrongMethod(q, prefix, assessment.verdict.right)) {
          saveAnswer(q, assessment.verdict);
          const moved = moveTo(nextQ, trimmed);
          return { ...moved, speak: `${shortPraise(lesson, assessment.verdict)} ${moved.speak}` };
        }
      }
    }

    // 2. Clear skip alone ("下一题", "耶下一题下一题", "跳过"): move once without creating a mistake.
    if (CLEAR_SKIP.test(trimmed)) {
      return nextQ && moveTo(nextQ, trimmed);
    }

    // 3. Final affirmative ("Yes", "yes.", "好", "OK") only when bound to THIS question's completion prompt.
    if (!PURE_YES.test(trimmed)) return undefined;
    if (st.phase === 'awaiting_retry' || st.phase === 'awaiting_confirm') return undefined;
    if (st.phase === 'awaiting_teaching' && st.hasMoreTeaching) {
      setState(q.n, { phase: 'awaiting_next', hasMoreTeaching: false });
      lastPrompt = hasNextAfter(q.n) ? { n: q.n, kind: 'understand_done' } : undefined;
      return undefined;
    }
    const boundPrompt = lastPrompt?.n === q.n
      && (lastPrompt.kind === 'next' || (lastPrompt.kind === 'understand_done' && !st.hasMoreTeaching));
    const promptAllowsAdvance = st.phase === 'awaiting_next' || boundPrompt;
    return promptAllowsAdvance && nextQ ? moveTo(nextQ, trimmed) : undefined;
  };

  const directAnswerFor = (text: string, focus?: number): string | undefined => {
    const q = questionAt(lesson, focus);
    const blank = letterBlank(q);
    if (blank) {
      const res = handleLetterSpoken(letterDeps, q, blank, text, lastLine);
      return res.kind === 'reply' ? (lastLine = res.speak) : undefined;
    }
    if (extractMeaningWord(text) || needsHelp(text)) return undefined;
    const assessment = assessReadingAnswer(q, text);
    if (assessment.kind === 'retry') return assessment.prompt;
    if (assessment.kind === 'confirm') {
      setState(q.n, { phase: 'awaiting_confirm', hasMoreTeaching: false, pendingCandidate: assessment.candidate, pendingReason: assessment.reason });
      return confirmPrompt(lesson.subject, assessment.candidate, assessment.reason);
    }
    if (assessment.kind !== 'verdict' || hidesWrongMethod(q, text, assessment.verdict.right)) return undefined;
    saveAnswer(q, assessment.verdict);
    recordVerdictPhase(q, assessment.verdict);
    return conciseDirectReply(lesson, q, assessment.verdict, hasNextAfter(q.n));
  };

  const gradeConfirmed = (q: KeyedQuestion, answer: string): TurnOutcome => {
    setState(q.n, { phase: 'awaiting_answer', hasMoreTeaching: false });
    const verdict = judgeReading(q, answer);
    if (!verdict) return { kind: 'reply', speak: lesson.subject === 'english' ? 'Got it! Try saying your answer again.' : '好，再告诉我一次你的答案吧。' };
    saveAnswer(q, verdict);
    recordVerdictPhase(q, verdict);
    return { kind: 'reply', speak: conciseDirectReply(lesson, q, verdict, hasNextAfter(q.n)) };
  };

  const remember = (o: TurnOutcome): TurnOutcome => (o.kind === 'reply' || o.kind === 'advance' ? (lastLine = o.speak, o) : o);
  const resolveTurn = (text: string, focus?: number, lastBotText?: string): TurnOutcome => {
    const trimmed = text.trim();
    if (!trimmed) return { kind: 'continue' };
    const botLine = lastBotText ?? lastLine;
    const q = questionAt(lesson, focus);
    const english = lesson.subject === 'english';
    // 0. Ignore a one-shot duplicate final navigation echo (e.g. a second final "Yes." arriving immediately after moving to q.n).
    if (recentAdvance) {
      const dup = recentAdvance.to === q.n && norm(trimmed) === recentAdvance.normText;
      recentAdvance = undefined;
      if (dup) return { kind: 'ignore' };
    }
    const st = getState(q.n);
    const letterOut = letterResolve(letterDeps, q, st.phase, trimmed, TRAILING_NEXT.test(trimmed) && !CLEAR_SKIP.test(trimmed), () => advanceFor(trimmed, q.n, botLine), botLine);
    if (letterOut) return remember(letterOut);
    // A reread preserves any other pending action and never passes through answer grading.
    if (REREAD.test(trimmed)) return { kind: 'reply', speak: spokenNextLine(q, lesson.subject) };

    // 1. Confirmation turn ("Did you say 'bee'?"): resolve confirmation before any persistence.
    if (st.phase === 'awaiting_confirm' && st.pendingCandidate) {
      const step = confirmStep(lesson.subject, trimmed, st, isMainMissingQuestion(q));
      if (step.kind === 'grade') return gradeConfirmed(q, step.answer);
      if (step.kind === 'say') {
        if (step.pending) setState(q.n, { ...st, pendingCandidate: step.pending });
        else resetQuestion(q.n);
        return { kind: 'reply', speak: step.speak };
      }
      setState(q.n, { phase: 'awaiting_answer', hasMoreTeaching: false });
      if (step.kind === 'skip') { // "继续" instead of a yes: move on as "下一题" does, saving nothing.
        const moved = resolveTurn('下一题', q.n);
        if (moved.kind === 'advance') recentAdvance = { to: moved.nextN, normText: norm(trimmed) };
        return moved;
      }
    }

    // 2. Retry acknowledgment (e.g. math wrong -> "好"): stay on same question, zero DB write.
    if (st.phase === 'awaiting_retry' && (PURE_YES.test(trimmed) || PURE_NO.test(trimmed))) {
      setState(q.n, { phase: 'awaiting_answer', hasMoreTeaching: false });
      lastPrompt = undefined;
      return { kind: 'reply', speak: retryReply(english, PURE_YES.test(trimmed)) };
    }

    // 3. Declining a next-question prompt ("No" after praise), or closing Yes/No after finishing the final question: zero DB write.
    if (st.phase === 'finished' && (PURE_YES.test(trimmed) || PURE_NO.test(trimmed))) {
      return { kind: 'reply', speak: english ? 'You already finished all the questions! Great work!' : '这页的题都已经做完啦，真棒！' };
    }
    if ((st.phase === 'awaiting_next' || (lastPrompt?.n === q.n && lastPrompt.kind === 'next')) && PURE_NO.test(trimmed)) {
      resetQuestion(q.n);
      return { kind: 'reply', speak: english ? 'Okay, take your time and tell me when you are ready.' : '好的，先不急，准备好了告诉我。' };
    }

    // 4. Intermediate teaching responses ("Yes" or "No" to "Do you understand?"): stay on current question, zero DB write.
    if (st.phase === 'awaiting_teaching' && PURE_NO.test(trimmed)) {
      lastPrompt = undefined;
      return { kind: 'continue' };
    }
    if (st.phase === 'awaiting_teaching' && st.hasMoreTeaching && PURE_YES.test(trimmed)) {
      setState(q.n, { phase: 'awaiting_teaching', hasMoreTeaching: false });
      lastPrompt = undefined;
      return { kind: 'continue' };
    }

    // 5. Navigation: answer+next, clear skip, or bound final Yes.
    const adv = advanceFor(trimmed, q.n, botLine);
    if (adv) return remember({ kind: 'advance', ...adv });
    if (CLEAR_SKIP.test(trimmed)) {
      return { kind: 'reply', speak: english ? 'That was the last question!' : '这已经是最后一题啦！' };
    }
    // Last-question answer + 下一题 (e.g. "Orange 下一题" or "apple 下一题" on the final item): grade prefix once.
    if (TRAILING_NEXT.test(trimmed)) {
      const prefix = trimmed.replace(TRAILING_NEXT, '').trim();
      if (prefix && !letterBlank(q) && !rightReading(q, trimmed)) { // the whole reply being right wins
        const directLast = directAnswerFor(prefix, q.n);
        if (directLast) return { kind: 'reply', speak: directLast };
      }
    }

    // 6. Help / pronunciation / meaning / math translation guide before grading.
    const isHelp = needsHelp(trimmed) || Boolean(extractMeaningWord(trimmed) || extractPronounceWord(trimmed));
    const guided = guideFor(trimmed, q.n);
    if (guided) {
      setState(q.n, { phase: ASKED_RETRY.test(guided) ? 'awaiting_retry' : 'awaiting_answer', hasMoreTeaching: false });
      lastPrompt = ASKED_RETRY.test(guided) ? { n: q.n, kind: 'retry' } : undefined;
      if (isHelp) opts.onHelp?.(q.n, trimmed);
      return { kind: 'reply', speak: guided };
    }
    if (isHelp) {
      resetQuestion(q.n);
      opts.onHelp?.(q.n, trimmed);
      return { kind: 'continue' };
    }

    // Unbound acknowledgments are not wrong answers; printed dialogue responses remain gradeable.
    if ((PURE_YES.test(trimmed) || PURE_NO.test(trimmed)) && !acceptsActionAnswer(q, trimmed)) {
      return { kind: 'reply', speak: english ? 'What is your answer?' : '你觉得答案是什么？' };
    }

    // 7. Answer grading or uncertain confirmation (never on a letter blank).
    if (letterBlank(q)) return { kind: 'continue' };
    const direct = directAnswerFor(trimmed, q.n);
    if (direct) return { kind: 'reply', speak: direct };

    return { kind: 'continue' };
  };

  return {
    setAutoNext: (on: boolean) => { autoNext = on; },
    setFocus: changeFocus,
    noteBotTurn: (text: string, focus?: number) => {
      const q = questionAt(lesson, focus);
      lastLine = text;
      const st = getState(q.n);
      if (ASKED_RETRY.test(text)) {
        setState(q.n, { phase: 'awaiting_retry', hasMoreTeaching: false });
        lastPrompt = { n: q.n, kind: 'retry' };
        return;
      }
      if (st.phase === 'awaiting_teaching' && st.hasMoreTeaching) return;
      if (ASKED_NEXT.test(text)) {
        const hasNext = hasNextAfter(q.n);
        setState(q.n, { phase: hasNext ? 'awaiting_next' : 'finished', hasMoreTeaching: false });
        lastPrompt = hasNext ? { n: q.n, kind: 'next' } : undefined;
        return;
      }
      if (ASKED_UNDERSTAND.test(text) && !st.hasMoreTeaching && (st.phase === 'awaiting_teaching' || st.phase === 'awaiting_next' || VERDICT_EXPLAINED.test(text))) {
        const hasNext = hasNextAfter(q.n);
        lastPrompt = hasNext ? { n: q.n, kind: 'understand_done' } : undefined;
      }
    },
    noteAudioDone: () => { recentAdvance = undefined; },
    resolveTurn,
    guide: guideFor,
    autoAdvance: advanceFor,
    directAnswer: directAnswerFor,
    specs: specs as readonly ToolSpec[],
    run: async (calls: readonly ToolCall[]): Promise<ToolOutput[]> => {
      const hasNext = calls.some((c) => c.name === 'next_question');
      const advance = batchAdvance(() => opts.focus?.(), () => focusRevision, runNext);
      const one = async (c: ToolCall) => toToolOutput(c.callId, await runOne(c, hasNext, advance)); // H2 (R70)
      // Together, so the note lookups of one batch share one 4 s limit (T128 N4).
      if (!hasNext) return Promise.all(calls.map(one));
      // A batch that moves on looks nothing up and keeps its strict order.
      return calls.reduce<Promise<ToolOutput[]>>(async (done, c) => [...await done, await one(c)], Promise.resolve([]));
    },
  };
};
