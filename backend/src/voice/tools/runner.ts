// Runs the voice model's tool calls for one Talk session. The session's checked sheet and practice set live in
// this closure (I/O edge); the logic is in sheet.ts / practice.ts / summary.ts. Every failure becomes an
// { error } result so the model can say something kind — a tool never crashes the conversation.
import { z } from 'zod';
import { problemsOf, type AttemptInput } from '@tutor/shared';
import type { ToolCall } from '../seeduplex/events';
import type { PracticeSet } from '../../brain/practice';
import type { PracticeSource } from '../../brain/prompts';
import type { LearnerSummary } from '../../memory/summary';
import { confirmReading, newSheet, pendingIds, sheetAttempts, sheetForVoice, type Sheet } from './sheet';
import { answerPractice, practiceForVoice, startPractice, type PracticeState } from './practice';
import { summaryForVoice } from './summary';

export type ToolDeps = {
  askBrowser: (callId: string, name: string) => Promise<unknown>; // check_homework: the page takes the photo and grades it
  practice: (src: PracticeSource) => Promise<PracticeSet>;
  learner: () => LearnerSummary;
  save: (list: AttemptInput[]) => void;
  show: (m: object) => void; // on-screen updates for the Talk page
};
export type ToolOutput = { callId: string; output: unknown };

const subject = z.enum(['math', 'english']);
const gradedItem = z.object({ question: z.string(), student_answer: z.string(), correct_answer: z.string(), is_correct: z.boolean() }).passthrough();
const photoReply = z.union([
  z.object({ ok: z.literal(true), sheet: z.object({ worksheetId: z.string(), subject, title: z.string(), items: z.array(gradedItem).min(1), skipped: z.array(z.string()).optional() }) }),
  z.object({ ok: z.literal(false), reason: z.string() }),
]);
const practiceArgs = z.object({ skill: z.string().trim().min(1).max(60), subject: subject.optional(), from_mistake: z.boolean().optional() });
const recordArgs = z.object({ source: z.enum(['homework', 'practice']), id: z.coerce.number().int(), answer: z.union([z.string(), z.number()]).transform(String).pipe(z.string().max(200)) }); // a number is fine; null is not an answer

const NO_PHOTO: Record<string, string> = {
  cancelled: '她还没有拍照片。问问她要不要现在拍，准备好了再调用 check_homework。',
  timeout: '等了很久没有收到照片。问问她是不是还要检查作业。',
  superseded: '这次调用已经被后面一次 check_homework 代替了，不用回应它。',
};

export const makeTools = (d: ToolDeps) => {
  let sheet: Sheet | undefined;
  let practice: PracticeState | undefined;

  const flush = () => {
    const done = sheet;
    sheet = undefined;
    const list = done ? sheetAttempts(done) : [];
    if (list.length) d.save(list);
  };
  const showSheet = (s: Sheet) =>
    d.show({ type: 'show', view: 'sheet', subject: s.subject, title: s.title, items: s.items, pending: [...pendingIds(s)] });

  const checkHomework = async (callId: string) => {
    const reply = photoReply.safeParse(await d.askBrowser(callId, 'check_homework'));
    if (!reply.success) return { error: '照片批改的结果看不懂，请她再拍一次。' };
    if (!reply.data.ok) return { error: NO_PHOTO[reply.data.reason] ?? `这次没批改成：${reply.data.reason}` };
    flush(); // the previous sheet of this session is saved before the new one replaces it
    sheet = newSheet(reply.data.sheet as Parameters<typeof newSheet>[0]);
    showSheet(sheet);
    return sheetForVoice(sheet);
  };

  const mistakesFor = (subj: 'math' | 'english', fromMistake?: boolean) => {
    if (!fromMistake) return [];
    if (sheet) return problemsOf(sheet.items).filter((p) => !p.right).map(({ question, student, correct }) => ({ question, student, correct }));
    return d.learner().recentMistakes.filter((m) => m.subject === subj).slice(0, 5)
      .map(({ question, student, correct }) => ({ question, student, correct }));
  };

  const makePracticeTool = async (args: z.infer<typeof practiceArgs>) => {
    const subj = args.subject ?? sheet?.subject ?? 'math';
    const mistakes = mistakesFor(subj, args.from_mistake);
    const set = await d.practice({ subject: subj, skill: args.skill, ...(mistakes.length ? { mistakes } : {}) })
      .catch((e: Error) => { throw new Error(`出题失败了：${e.message}`); });
    practice = startPractice(set);
    d.show({ type: 'show', view: 'practice', set });
    return practiceForVoice(set);
  };

  const record = (args: z.infer<typeof recordArgs>) => {
    if (args.source === 'practice') {
      const r = answerPractice(practice, args.id, args.answer);
      practice = r.state;
      if (r.attempt) d.save([r.attempt]);
      d.show({ type: 'show', view: 'practiceMark', id: args.id, verdict: r.verdict });
      return r.verdict;
    }
    if (!sheet) return { error: '还没有检查作业，先调用 check_homework。' };
    const r = confirmReading(sheet, args.id, args.answer);
    sheet = r.sheet;
    showSheet(sheet);
    return r.verdict;
  };

  const withArgs = <T>(schema: z.ZodType<T>, args: unknown, f: (a: T) => unknown) => {
    const a = schema.safeParse(args);
    return a.success ? f(a.data) : { error: `参数不对：${a.error.issues.map((i) => i.path.join('.') || i.message).join(', ')}` };
  };

  const runOne = async (c: ToolCall): Promise<unknown> => {
    switch (c.name) {
      case 'check_homework': return checkHomework(c.callId);
      case 'make_practice': return withArgs(practiceArgs, c.args, makePracticeTool);
      case 'get_learner_summary': return summaryForVoice(d.learner());
      case 'record_attempt': return withArgs(recordArgs, c.args, record);
      default: return { error: `unknown tool ${c.name}` };
    }
  };

  const safe = (c: ToolCall) => runOne(c).catch((e: Error) =>
    ({ error: e.message.startsWith('出题失败') ? e.message : `工具出错了：${e.message}` }));

  return {
    run: (calls: readonly ToolCall[]): Promise<ToolOutput[]> =>
      Promise.all(calls.map(async (c) => ({ callId: c.callId, output: await safe(c) }))),
    flush,
  };
};
