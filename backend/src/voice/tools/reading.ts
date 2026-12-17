// D69: the voice tools of a 拍照读题 session. She says an answer (even a bare option like "Yes, I am") or asks
// "is grandfather right?": the model calls check_answer and code marks it against the key on the server.
import { mathVoice } from '../../brain/math-reading';
import { z } from 'zod';
import { answerIn, judgeReading, spokenDeep, type Subject } from '@tutor/shared';
import type { ToolCall, ToolSpec } from '../seeduplex/events';
import { questionAt, verdictRule, type KeyedLesson, type KeyedQuestion } from '../../brain/reading';
import { MAKE_VIDEO } from './specs';
import type { ToolOutput } from './runner';
import type { VideoTask } from '../../video/happywan';

export const CHECK_ANSWER: ToolSpec = {
  name: 'check_answer',
  description: '拍照读题：她直接说出某道题的答案或选项（如只说 "Yes, I am"、"uncle"、"in"，就算没说“对吗”），或者问“我选的对吗”“is it grandfather?”时必须立即调用。代码按答案核对，返回对错、正确答案和怎么讲。她问意思、怎么读、怎么做时不要调用：那是提问。',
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

export type OnReadingAnswer = (n: number, answer: string) => void;
export type ReadingKitOptions = {
  onAnswer?: OnReadingAnswer;
  video?: (topic: string) => Promise<VideoTask>;
  show?: (m: object) => void;
  autoNext?: boolean;
  focus?: () => number | undefined;
};

const ASKED_NEXT = /shall we (?:do|go to) the next|next one\??\s*$|要做下一题|下一题吗/i;
const PURE_YES = /^(?:yes|yeah|yep|ok|okay|sure|next|next one|go on|好|好的|要|行|嗯|继续|下一题|可以)[.!。！？\s]*$/i;

export const spokenNextLine = (q: KeyedQuestion, subject: Subject): string => {
  if (subject === 'math' && /[a-z]{2,}/i.test(q.sentence)) return q.meaning;
  const body = q.options.length ? `${q.sentence} ${q.options.join('. ')}` : q.sentence;
  const label = q.label ?? String(q.n);
  return subject === 'english' ? `Question ${label}. ${body}` : `第 ${label} 题。${body}`;
};

const checkAnswer = (lesson: KeyedLesson, raw: Record<string, unknown>, onAnswer?: OnReadingAnswer) => {
  const a = args.parse(raw);
  const q = questionAt(lesson, a.n);
  const verdict = judgeReading(q, answerIn(q, a.answer) ?? a.answer);
  if (!verdict) return { checked: false, n: q.n, next: NOT_CHECKED };
  onAnswer?.(q.n, verdict.answer);
  return {
    checked: true, n: q.n, right: verdict.right, her_answer: verdict.answer, correct_answer: verdict.correct, options: q.options,
    next: lesson.subject === 'math'
      ? '只说对错，答错请她再试。不说正确答案或方法，明确问怎么做才给下一步提示。'
      : verdictRule(verdict, q.options, lesson.subject === 'english'),
  };
};

const nextQuestionOf = (lesson: KeyedLesson, focus?: number): KeyedQuestion | undefined => {
  const idx = lesson.questions.findIndex((q) => q.n === focus);
  return lesson.questions[(idx < 0 ? 0 : idx) + 1];
};

const conciseDirectReply = (lesson: KeyedLesson, verdict: { answer: string; right: boolean; correct: string }): string => {
  if (lesson.subject === 'math') {
    return verdict.right ? '答对啦！要做下一题吗？' : '这次还不对，再试一次好吗？';
  }
  if (lesson.subject === 'english') {
    return verdict.right
      ? `Great job, "${verdict.correct}" is right! Shall we do the next one?`
      : `Not quite, "${verdict.answer}" doesn't fit here—the right answer is "${verdict.correct}". Do you understand?`;
  }
  return verdict.right
    ? `答对啦，“${verdict.correct}”是对的！要做下一题吗？`
    : `“${verdict.answer}”还不太对，正确答案是“${verdict.correct}”。明白了吗？`;
};

const normalizeOpts = (o?: OnReadingAnswer | ReadingKitOptions): ReadingKitOptions =>
  (typeof o === 'function' ? { onAnswer: o } : (o ?? {}));

export const readingKit = (lesson: KeyedLesson, optsOrAnswer?: OnReadingAnswer | ReadingKitOptions) => {
  const opts = normalizeOpts(optsOrAnswer);
  const specs: ToolSpec[] = [
    CHECK_ANSWER,
    ...(opts.autoNext ? [NEXT_QUESTION] : []),
    ...(opts.video ? [MAKE_VIDEO] : []),
  ];
  const runOne = async (c: ToolCall): Promise<unknown> => {
    if (c.name === 'check_answer') return checkAnswer(lesson, c.args ?? {}, opts.onAnswer);
    if (c.name === 'next_question' && opts.autoNext) {
      const nextQ = nextQuestionOf(lesson, opts.focus?.());
      if (!nextQ) return { moved: false, done: true, next: '已经是最后一题啦！用一句简短的话夸夸她全部做完了。' };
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
  return {
    guide: lesson.subject === 'math' ? mathVoice(lesson.questions) : undefined,
    autoAdvance: opts.autoNext
      ? (text: string, focus?: number, lastBotText = '') => {
          if (!ASKED_NEXT.test(lastBotText) || !PURE_YES.test(text.trim())) return undefined;
          const nextQ = nextQuestionOf(lesson, focus);
          if (!nextQ) return undefined;
          return { nextN: nextQ.n, speak: spokenNextLine(nextQ, lesson.subject) };
        }
      : undefined,
    directAnswer: (text: string, focus?: number) => {
      const q = questionAt(lesson, focus);
      const found = answerIn(q, text);
      if (!found) return undefined;
      const verdict = judgeReading(q, found);
      if (!verdict) return undefined;
      opts.onAnswer?.(q.n, verdict.answer);
      return conciseDirectReply(lesson, verdict);
    },
    specs: specs as readonly ToolSpec[],
    run: async (calls: readonly ToolCall[]): Promise<ToolOutput[]> => Promise.all(calls.map(async (c) => ({
      callId: c.callId,
      output: spokenDeep(await runOne(c)), // H2 (R70)
    }))),
  };
};
