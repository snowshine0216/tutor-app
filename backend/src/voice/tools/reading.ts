// D69: the voice tools and turn controller of a 拍照读题 session.
// One pure answer checker, one question order, and one turn state machine govern speech, tools and navigation.
import { mathVoice } from '../../brain/math-reading';
import { AFFIRMATION as PURE_YES, DECLINE as PURE_NO, REREAD, CLEAR_SKIP, COMMANDS } from './reading-action';
import { answersBlank, confirmNext, confirmPrompt, confirmReason, confirmStep, heldLetter, toolCorrects, toolRefuses, type ConfirmReason } from './letter-confirm';
import { z } from 'zod';
import { answerAfterPrompt, assessReadingAnswer, extractMeaningWord, extractPronounceWord, isHelpQuestion, judgeReading, norm, optionIndex, rightReading, spokenDeep, type ReadingVerdict, type Subject } from '@tutor/shared';
import type { ToolCall, ToolSpec } from '../seeduplex/events';
import { questionAt, verdictRule, type KeyedLesson, type KeyedQuestion } from '../../brain/reading';
import { needsHelp } from '../../brain/reading-intent';
import { MAKE_VIDEO } from './specs';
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
const videoArgs = z.object({ topic: z.string().trim().min(1).max(300) });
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

// Grade 1 English core vocabulary contextual glossary so spoken "<word> 是什么意思" always explains the word first.
const WORD_GLOSSARY: Readonly<Record<string, string>> = {
  before: '在……之前', after: '在……之后', under: '在……下面', behind: '在……后面',
  between: '在……之间', beside: '在……旁边', above: '在……上面', near: '在……附近',
  each: '每一个', every: '每一个', both: '两个都', all: '全部', many: '许多', much: '许多',
  some: '一些', any: '任何/一些', more: '更多', less: '更少', first: '第一/先', last: '最后',
  always: '总是', never: '从不', often: '经常', sometimes: '有时', usually: '通常',
  today: '今天', tomorrow: '明天', yesterday: '昨天', morning: '早上', afternoon: '下午',
  evening: '傍晚', night: '晚上', breakfast: '早饭', lunch: '午饭', dinner: '晚饭',
  hungry: '饿的', thirsty: '渴的', happy: '开心的', sad: '难过的', tired: '累的',
  tall: '高的', short: '矮的/短的', big: '大的', small: '小的', long: '长的',
  fast: '快的', slow: '慢的', hot: '热的', cold: '冷的', warm: '暖和的', cool: '凉爽的',
  fruit: '水果', soup: '汤', tongue: '舌头', orange: '橙子/橙色', apple: '苹果',
  banana: '香蕉', water: '水', milk: '牛奶', bread: '面包', rice: '米饭', noodles: '面条',
  family: '家庭/家人', father: '爸爸', mother: '妈妈', brother: '哥哥/弟弟', sister: '姐姐/妹妹',
  grandfather: '爷爷/外公', grandmother: '奶奶/外婆', uncle: '叔叔/舅舅', aunt: '阿姨/姑姑',
  cousin: '堂/表兄弟姐妹', friend: '朋友', teacher: '老师', student: '学生',
  school: '学校', classroom: '教室', library: '图书馆', garden: '花园', kitchen: '厨房',
  bedroom: '卧室', bathroom: '洗手间', wash: '洗', brush: '刷', clean: '打扫/干净的',
  eat: '吃', drink: '喝', sleep: '睡觉', play: '玩', read: '读', write: '写', draw: '画',
  please: '请', sorry: '对不起', sure: '当然', here: '这里', there: '那里',
  where: '在哪里', when: '什么时候', who: '谁', whose: '谁的', which: '哪一个',
  what: '什么', why: '为什么', how: '怎么样', match: '配对/连线', circle: '圈出',
  complete: '补全', choose: '选择', fill: '填写', blank: '空格',
  left: '左边', right: '右边/对的', early: '早的', late: '晚的', start: '开始', finish: '完成',
  like: '喜欢', want: '想要', need: '需要', have: '有', give: '给', take: '拿',
};

const normalizedOrder = (lesson: KeyedLesson, order?: readonly number[]): number[] => {
  const valid = new Set(lesson.questions.map((q) => q.n));
  const picked = (order ?? []).filter((n, i, arr) => valid.has(n) && arr.indexOf(n) === i);
  const rest = lesson.questions.map((q) => q.n).filter((n) => !picked.includes(n));
  return [...picked, ...rest];
};

const nextQuestionOf = (lesson: KeyedLesson, order: readonly number[], focus?: number): KeyedQuestion | undefined => {
  const curN = focus !== undefined && order.includes(focus) ? focus : order[0];
  const idx = order.indexOf(curN);
  const nextN = idx >= 0 ? order[idx + 1] : undefined;
  return nextN === undefined ? undefined : lesson.questions.find((q) => q.n === nextN);
};

export const spokenNextLine = (q: KeyedQuestion, subject: Subject): string => {
  if (subject === 'math' && /[a-z]{2,}/i.test(q.sentence)) return q.meaning;
  const body = q.options.length ? `${q.sentence} ${q.options.join('. ')}` : q.sentence;
  const label = q.label ?? String(q.n);
  return subject === 'english' ? `Question ${label}. ${body}` : `第 ${label} 题。${body}`;
};

const conciseDirectReply = (
  lesson: KeyedLesson,
  q: KeyedQuestion,
  verdict: ReadingVerdict,
  hasNext: boolean,
): string => {
  if (lesson.subject === 'math') {
    if (verdict.right) return hasNext ? '答对啦！要做下一题吗？' : '答对啦！这页的题都做完啦！';
    return '这次还不对，再试一次好吗？';
  }
  if (lesson.subject === 'english') {
    if (verdict.right) {
      return hasNext
        ? `Great job, "${verdict.correct}" is right! Shall we do the next one?`
        : `Great job, "${verdict.correct}" is right! You finished all the questions!`;
    }
    if (q.options.length > 0) {
      return `Not quite, "${verdict.answer}" doesn't fit here—the right answer is "${verdict.correct}". Do you understand?`;
    }
    return hasNext
      ? `Not quite, "${verdict.answer}" doesn't fit here—the right answer is "${verdict.correct}". Shall we do the next one?`
      : `Not quite, "${verdict.answer}" doesn't fit here—the right answer is "${verdict.correct}".`;
  }
  if (verdict.right) {
    return hasNext ? `答对啦，“${verdict.correct}”是对的！要做下一题吗？` : `答对啦，“${verdict.correct}”是对的！这页的题都做完啦！`;
  }
  return q.options.length > 0
    ? `“${verdict.answer}”还不太对，正确答案是“${verdict.correct}”。明白了吗？`
    : hasNext
      ? `“${verdict.answer}”还不太对，正确答案是“${verdict.correct}”。要做下一题吗？`
      : `“${verdict.answer}”还不太对，正确答案是“${verdict.correct}”。`;
};

const shortPraise = (lesson: KeyedLesson, verdict: ReadingVerdict): string => {
  if (lesson.subject === 'english') {
    return verdict.right
      ? `Great job, "${verdict.correct}" is right!`
      : `Not quite—the right answer is "${verdict.correct}".`;
  }
  return verdict.right
    ? `答对啦，“${verdict.correct}”是对的！`
    : `这题正确答案是“${verdict.correct}”。`;
};

const GENERAL_MEANING = /什么意思|啥意思|意思呀|这题(?:是?什么|的)意思|what does (?:it|this|the question) mean/i;

const meaningGuide = (lesson: KeyedLesson, q: KeyedQuestion, text: string): string | undefined => {
  const pronounce = extractPronounceWord(text);
  if (pronounce) {
    const spelled = pronounce.replace(/[^a-zA-Z]/g, '').split('').join('-');
    return `慢慢跟我读：${pronounce}，${spelled}，${pronounce}。你跟着读一遍好吗？`;
  }
  const word = extractMeaningWord(text);
  if (word) {
    const low = word.toLowerCase();
    const fromKeywords = q.keywords.find((k) => k.word.toLowerCase() === low)?.meaning;
    const gloss = fromKeywords ?? WORD_GLOSSARY[low];
    if (gloss) {
      return `${word} 在这里是“${gloss}”的意思。你想试着答一下这题吗？`;
    }
    return undefined;
  }
  if (GENERAL_MEANING.test(text)) {
    return `${q.meaning} 你想试着答一答吗？`;
  }
  return undefined;
};

const normalizeOpts = (o?: OnReadingAnswer | ReadingKitOptions): ReadingKitOptions =>
  (typeof o === 'function' ? { onAnswer: o } : (o ?? {}));

export const readingKit = (lesson: KeyedLesson, optsOrAnswer?: OnReadingAnswer | ReadingKitOptions) => {
  const opts = normalizeOpts(optsOrAnswer);
  const order = normalizedOrder(lesson, opts.order);
  let autoNext = Boolean(opts.autoNext);
  const states = new Map<number, TurnState>();
  let lastPrompt: PromptRecord | undefined;
  let recentAdvance: { to: number; normText: string } | undefined;
  const getState = (n: number): TurnState => states.get(n) ?? { phase: 'awaiting_answer', hasMoreTeaching: false };
  const setState = (n: number, state: TurnState) => { states.set(n, state); };
  const resetQuestion = (n: number) => {
    setState(n, { phase: 'awaiting_answer', hasMoreTeaching: false });
    lastPrompt = undefined;
    recentAdvance = undefined;
  };

  // F03: a letter question gives way to her answer, before any other reading of the reply, and closes on a repeat.
  const yieldLetter = (q: KeyedQuestion, said: string, commands: readonly RegExp[]) => {
    if (getState(q.n).pendingReason === 'letter' && (REREAD.test(said) || answersBlank(q, said, commands))) resetQuestion(q.n);
  };

  const specs: ToolSpec[] = [
    CHECK_ANSWER,
    ...(opts.autoNext ? [NEXT_QUESTION] : []),
    ...(opts.video ? [MAKE_VIDEO] : []),
  ];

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

  const acceptsActionAnswer = (q: KeyedQuestion, text: string): boolean =>
    optionIndex(text, q.options) >= 0 || (q.answerSpec?.kind === 'english-fill'
      && q.answerSpec.accepted.some((answer) => norm(answer) === norm(text)));

  const checkAnswer = (raw: Record<string, unknown>) => {
    const a = args.parse(raw);
    const activeFocus = opts.focus?.();
    if (activeFocus !== undefined && (a.n === undefined ? lesson.questions.length > 1 : a.n !== activeFocus)) {
      return { checked: false, stale: true, n: activeFocus, next: '孩子已经切到新的一题了，请只讲当前屏幕上这一题。' };
    }
    const q = questionAt(lesson, a.n ?? activeFocus);
    yieldLetter(q, a.answer, []); // a tool call's bare word is judged by the checks below, as main does
    const curState = getState(q.n);
    if (curState.phase === 'awaiting_next' || curState.phase === 'finished') {
      return {
        checked: false, not_an_answer: true, n: q.n,
        next: '这道题已经核对完成啦，不要再重复判分。',
      };
    }
    const isExactOption = q.options.length > 0 && optionIndex(a.answer, q.options) >= 0;
    if (!isExactOption && !(curState.phase === 'awaiting_confirm' && toolCorrects(q, a.answer)) && (isHelpQuestion(answerAfterPrompt(q, a.answer)) || needsHelp(a.answer) || Boolean(extractMeaningWord(a.answer) || extractPronounceWord(a.answer)))) {
      if (curState.pendingReason === 'letter') resetQuestion(q.n); return { // as spoken help does: a later yes saves nothing
        checked: false, not_an_answer: true, n: q.n,
        next: '她在提问，不是在作答。不要判对错，也不要泄露答案，先回答她的问题再请她试着作答。',
      };
    }
    if (curState.phase === 'awaiting_confirm' && toolRefuses(q, a.answer)) resetQuestion(q.n);
    const promptResponse = (curState.phase === 'awaiting_retry' || curState.phase === 'awaiting_teaching') && (PURE_YES.test(a.answer) || PURE_NO.test(a.answer));
    if (promptResponse || REREAD.test(a.answer) || (!acceptsActionAnswer(q, a.answer)
      && (CLEAR_SKIP.test(a.answer) || PURE_YES.test(a.answer) || PURE_NO.test(a.answer)))) {
      return {
        checked: false, not_an_answer: true, n: q.n,
        next: '她不是在回答这道题，不要判错也不要泄露答案。',
      };
    }
    const assessment = heldLetter(q, a.answer, curState) ?? assessReadingAnswer(q, a.answer);
    if (assessment.kind === 'retry') { if (curState.phase === 'awaiting_confirm') resetQuestion(q.n); return { checked: false, n: q.n, next: assessment.prompt }; }
    if (assessment.kind === 'confirm') {
      setState(q.n, { phase: 'awaiting_confirm', hasMoreTeaching: false, pendingCandidate: assessment.candidate, pendingReason: confirmReason(assessment) });
      return {
        checked: false, n: q.n, confirm: true,
        next: confirmNext(lesson.subject, assessment.candidate, confirmReason(assessment)),
      };
    }
    if (assessment.kind !== 'verdict') return { checked: false, n: q.n, next: NOT_CHECKED };
    const verdict = assessment.verdict;
    opts.onAnswer?.(q.n, verdict.answer, verdict);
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

  const runOne = async (c: ToolCall): Promise<unknown> => {
    if (c.name === 'check_answer') return checkAnswer(c.args ?? {});
    if (c.name === 'next_question' && autoNext) {
      const curN = opts.focus?.() ?? order[0];
      const st = getState(curN);
      const canAdvance = st.phase === 'awaiting_next'
        || (lastPrompt?.n === curN && (lastPrompt.kind === 'next' || (lastPrompt.kind === 'understand_done' && !st.hasMoreTeaching)));
      if (!canAdvance) {
        return { moved: false, next: '孩子还没有完成当前这道题，先继续当前这一题。' };
      }
      const nextQ = nextQuestionOf(lesson, order, curN);
      if (!nextQ) {
        if (curN !== undefined) {
          setState(curN, { phase: 'finished', hasMoreTeaching: false });
          lastPrompt = undefined;
        }
        return { moved: false, done: true, next: '已经是最后一题啦！用一句简短的话夸夸她全部做完了。' };
      }
      resetQuestion(nextQ.n);
      opts.onAdvance?.(nextQ.n);
      opts.show?.({ type: 'show', view: 'nextQuestion', n: nextQ.n });
      return {
        moved: true, n: nextQ.n, label: nextQ.label, sentence: nextQ.sentence, options: nextQ.options,
        next: lesson.subject === 'english'
          ? 'Read this next question and all its options verbatim in English, then ask "What is your answer?" and stop.'
          : '照原文把这道新题和选项读出来，然后问她的答案并停下来等她。',
      };
    }
    if (c.name === 'make_video' && opts.video) {
      const parsed = videoArgs.safeParse(c.args ?? {});
      if (!parsed.success) return { error: '请说一下想看什么小演示。' };
      try {
        const task = await opts.video(parsed.data.topic);
        opts.show?.({ type: 'show', view: 'video', topic: parsed.data.topic, task });
        return { started: true, taskId: task.taskId, next: '告诉她小视频正在生成，等一两分钟会出现在屏幕上，现在先继续用一两句话聊这题。' };
      } catch (e) {
        return { error: (e as Error).message === 'video_off' ? '视频小演示还没有打开。' : (e as Error).message };
      }
    }
    return { error: `unknown tool ${c.name}` };
  };

  const mathGuide = lesson.subject === 'math' ? mathVoice(lesson.questions) : undefined;

  const guideFor = (text: string, focus?: number): string | undefined => {
    if (mathGuide) return mathGuide(text, focus);
    const q = questionAt(lesson, focus);
    return meaningGuide(lesson, q, text);
  };

  // Every move records her words, so a repeated final of the same words is ignored once.
  const moveTo = (nextQ: KeyedQuestion, said: string) => {
    resetQuestion(nextQ.n);
    recentAdvance = { to: nextQ.n, normText: norm(said) };
    return { nextN: nextQ.n, speak: spokenNextLine(nextQ, lesson.subject) };
  };

  const advanceFor = (text: string, focus?: number, _lastBotText = ''): { nextN: number; speak: string } | undefined => {
    const trimmed = text.trim();
    if (!trimmed) return undefined;
    const q = questionAt(lesson, focus);
    const st = getState(q.n);
    const nextQ = nextQuestionOf(lesson, order, q.n);

    // 1. Explicit answer + 下一题 (e.g. "Orange 下一题"): grade first, then advance once (only when a next question exists).
    if (TRAILING_NEXT.test(trimmed) && !CLEAR_SKIP.test(trimmed)
      && !(PURE_YES.test(trimmed) && st.phase === 'awaiting_next')) {
      if (!nextQ) return undefined;
      const prefix = trimmed.replace(TRAILING_NEXT, '').trim();
      if (prefix) {
        const assessment = assessReadingAnswer(q, prefix);
        if (assessment.kind === 'verdict') {
          opts.onAnswer?.(q.n, assessment.verdict.answer, assessment.verdict);
          const praise = shortPraise(lesson, assessment.verdict);
          const moved = moveTo(nextQ, trimmed);
          return { ...moved, speak: `${praise} ${moved.speak}` };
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
    if (extractMeaningWord(text) || needsHelp(text)) return undefined;
    const assessment = assessReadingAnswer(q, text);
    if (assessment.kind === 'retry') return assessment.prompt;
    if (assessment.kind === 'confirm') {
      setState(q.n, { phase: 'awaiting_confirm', hasMoreTeaching: false, pendingCandidate: assessment.candidate, pendingReason: confirmReason(assessment) });
      return confirmPrompt(lesson.subject, assessment.candidate, confirmReason(assessment));
    }
    if (assessment.kind !== 'verdict') return undefined;
    opts.onAnswer?.(q.n, assessment.verdict.answer, assessment.verdict);
    recordVerdictPhase(q, assessment.verdict);
    return conciseDirectReply(lesson, q, assessment.verdict, hasNextAfter(q.n));
  };

  const gradeConfirmed = (q: KeyedQuestion, answer: string): TurnOutcome => {
    setState(q.n, { phase: 'awaiting_answer', hasMoreTeaching: false });
    const verdict = judgeReading(q, answer);
    if (!verdict) return { kind: 'reply', speak: lesson.subject === 'english' ? 'Got it! Try saying your answer again.' : '好，再告诉我一次你的答案吧。' };
    opts.onAnswer?.(q.n, verdict.answer, verdict);
    recordVerdictPhase(q, verdict);
    return { kind: 'reply', speak: conciseDirectReply(lesson, q, verdict, hasNextAfter(q.n)) };
  };

  const resolveTurn = (text: string, focus?: number, lastBotText = ''): TurnOutcome => {
    const trimmed = text.trim();
    if (!trimmed) return { kind: 'continue' };
    const q = questionAt(lesson, focus);
    const english = lesson.subject === 'english';

    // 0. Ignore a one-shot duplicate final navigation echo (e.g. a second final "Yes." arriving immediately after moving to q.n).
    if (recentAdvance) {
      if (recentAdvance.to === q.n && norm(trimmed) === recentAdvance.normText) {
        recentAdvance = undefined;
        return { kind: 'ignore' };
      }
      recentAdvance = undefined;
    }

    yieldLetter(q, trimmed, COMMANDS);
    const st = getState(q.n);

    // A reread preserves any other pending action and never passes through answer grading.
    if (REREAD.test(trimmed)) return { kind: 'reply', speak: spokenNextLine(q, lesson.subject) };

    // 1. Confirmation turn ("Did you say 'bee'?"): resolve confirmation before any persistence.
    if (st.phase === 'awaiting_confirm' && st.pendingCandidate) {
      const step = confirmStep(q, lesson.subject, trimmed, st);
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
      return {
        kind: 'reply',
        speak: PURE_YES.test(trimmed)
          ? (english ? 'Great, try again! What is your answer?' : '好呀，再算算看，你觉得是多少？')
          : (english ? 'Okay, ask me for a hint whenever you want.' : '没关系，需要提示随时告诉我。'),
      };
    }

    // 3. Declining a next-question prompt ("No" after praise), or closing Yes/No after finishing the final question: zero DB write.
    if (st.phase === 'finished' && (PURE_YES.test(trimmed) || PURE_NO.test(trimmed))) {
      return {
        kind: 'reply',
        speak: english ? 'You already finished all the questions! Great work!' : '这页的题都已经做完啦，真棒！',
      };
    }
    if ((st.phase === 'awaiting_next' || (lastPrompt?.n === q.n && lastPrompt.kind === 'next')) && PURE_NO.test(trimmed)) {
      resetQuestion(q.n);
      return {
        kind: 'reply',
        speak: english ? 'Okay, take your time and tell me when you are ready.' : '好的，先不急，准备好了告诉我。',
      };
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
    const adv = advanceFor(trimmed, q.n, lastBotText);
    if (adv) return { kind: 'advance', ...adv };
    if (CLEAR_SKIP.test(trimmed)) {
      return { kind: 'reply', speak: english ? 'That was the last question!' : '这已经是最后一题啦！' };
    }
    // Last-question answer + 下一题 (e.g. "Orange 下一题" or "apple 下一题" on the final item): grade prefix once.
    if (TRAILING_NEXT.test(trimmed)) {
      const prefix = trimmed.replace(TRAILING_NEXT, '').trim();
      if (prefix && !rightReading(q, trimmed)) { // the whole reply being right wins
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

    // 7. Answer grading or uncertain confirmation.
    const direct = directAnswerFor(trimmed, q.n);
    if (direct) return { kind: 'reply', speak: direct };

    return { kind: 'continue' };
  };

  return {
    setAutoNext: (on: boolean) => { autoNext = on; },
    setFocus: (n: number) => { resetQuestion(n); },
    noteBotTurn: (text: string, focus?: number) => {
      const q = questionAt(lesson, focus);
      const st = getState(q.n);
      if (ASKED_RETRY.test(text)) {
        setState(q.n, { phase: 'awaiting_retry', hasMoreTeaching: false });
        lastPrompt = { n: q.n, kind: 'retry' };
        return;
      }
      if (st.phase === 'awaiting_teaching' && st.hasMoreTeaching) {
        return;
      }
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
      const out: ToolOutput[] = [];
      for (const c of calls) {
        out.push({ callId: c.callId, output: spokenDeep(await runOne(c)) }); // H2 (R70)
      }
      return out;
    },
  };
};
