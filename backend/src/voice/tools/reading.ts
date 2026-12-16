// D69: the one voice tool of a 拍照读题 session. She says an answer or asks "is grandfather right?": the model calls
// check_answer and code marks it against the key the read kept on the server. Every failure is a result, never a throw.
import { mathVoice } from '../../brain/math-reading';
import { z } from 'zod';
import { answerIn, judgeReading, spokenDeep } from '@tutor/shared';
import type { ToolCall, ToolSpec } from '../seeduplex/events';
import { questionAt, verdictRule, type KeyedLesson } from '../../brain/reading';
import type { ToolOutput } from './runner';

export const CHECK_ANSWER: ToolSpec = {
  name: 'check_answer',
  description: '拍照读题：她说出某道题的答案，或者问“我选的对吗”“is it grandfather?”时调用。代码按答案核对，返回对错、正确答案和怎么讲。她问意思、怎么读、怎么做时不要调用：那是提问。',
  parameters: {
    type: 'object', required: ['n', 'answer'],
    properties: {
      n: { type: 'integer', description: '第几道：lesson.questions 里的 n，不是 label（纸上的题号）' },
      answer: { type: 'string', description: '她的答案：她说的那个选项、数字或词' },
    },
  },
};

const args = z.object({
  n: z.coerce.number().int().optional().catch(undefined),
  answer: z.union([z.string(), z.number()]).transform(String).catch(''),
});
const NOT_CHECKED = '这道题代码不核对（填空、连线、一题好几处要答），或者没听清她的答案。不要说对或错：问问她是怎么想的，按题目讲讲思路，请她自己再检查一遍；没听清就请她再说一次。'; // D71

type OnAnswer = (n: number, answer: string) => void;

const checkAnswer = (lesson: KeyedLesson, raw: Record<string, unknown>, onAnswer?: OnAnswer) => {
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

export const readingKit = (lesson: KeyedLesson, onAnswer?: OnAnswer) => ({
  guide: lesson.subject === 'math' ? mathVoice(lesson.questions) : undefined,
  specs: [CHECK_ANSWER] as readonly ToolSpec[],
  run: async (calls: readonly ToolCall[]): Promise<ToolOutput[]> => calls.map((c) => ({
    callId: c.callId,
    output: spokenDeep(c.name === 'check_answer' ? checkAnswer(lesson, c.args ?? {}, onAnswer) : { error: `unknown tool ${c.name}` }), // H2 (R70)
  })),
});
