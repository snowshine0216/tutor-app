// Runs the voice model's tool calls for one Talk session. The session's checked sheet and practice set live in
// this closure (I/O edge); the logic is in sheet.ts / practice.ts / summary.ts. Every failure becomes an
// { error } result so the model can say something kind — a tool never crashes the conversation.
import { mathVoice } from '../../brain/math-reading';
import { z } from 'zod';
import { acceptedOf, answerKeyMatch, isHelpQuestion, optionIndex, problemsOf, SUBJECTS, type AttemptInput, type ItemOccurrence, type Subject } from '@tutor/shared';
import type { ToolCall } from '../seeduplex/events';
import type { PracticeSet } from '../../brain/practice';
import type { ExplainInput, PracticeSource } from '../../brain/prompts';
import type { LearnerSummary } from '../../memory/summary';
import { confirmReading, explainNeeds, newSheet, pendingIds, sheetAttempts, sheetOccurrences, sheetForVoice, sheetOpener, sheetText, withSheetExplanations, type Sheet, type SheetExplanation } from './sheet';
import { answerPractice, practiceForVoice, startPractice, type PracticeState } from './practice';
import { summaryForVoice } from './summary';
import { notARequest, optionSaid } from './said';
import type { VideoTask } from '../../video/happywan';
import { runTalkMethod, toToolOutput, withPlain, withPracticeNotes, type NoteLookup } from './get-method';
import { isRecordHelp } from '../../brain/note-intent';
import { NO_PHOTO, NOT_AN_ANSWER, VIDEO_OFF, WRITING_NEXT } from './runner-messages';

export type ToolDeps = {
  askBrowser: (callId: string, name: string) => Promise<unknown>; // check_homework: the page takes the photo and grades it
  practice: (src: PracticeSource) => Promise<PracticeSet>;
  learner: () => LearnerSummary;
  save: (list: AttemptInput[], items?: readonly (ItemOccurrence | undefined)[]) => void; // items: the server binds staged crops by occurrence
  show: (m: object) => void; // on-screen updates for the Talk page
  explain?: (subject: Subject, items: ExplainInput[], worksheetId: string) => Promise<SheetExplanation[]>; // D28
  video?: (topic: string) => Promise<VideoTask>; // only while 视频小演示 is on (B2)
  heard?: () => string; // her last finished sentence (F7)
  notes?: NoteLookup; // T128: per-chat question note lookup
};
export type ToolOutput = { callId: string; output: unknown; plainOutput?: unknown };

const subject = z.enum(SUBJECTS);
const gradedItem = z.object({ question: z.string(), student_answer: z.string(), correct_answer: z.string(), is_correct: z.boolean() }).passthrough();
const photoReply = z.union([
  z.object({ ok: z.literal(true), sheet: z.object({ worksheetId: z.string(), subject, title: z.string(), rightOptions: z.array(z.string()).optional(), notes: z.array(z.string()).optional(), items: z.array(gradedItem).min(1), skipped: z.array(z.string()).optional() }) }),
  z.object({ ok: z.literal(false), reason: z.string() }),
]);
const videoArgs = z.object({ topic: z.string().trim().min(1).max(300) });
// n: null or "" means the whole sheet (review #6); coercing them would ask for question 0.
const sheetTextArgs = z.object({ n: z.preprocess((v) => (v === null || v === '' ? undefined : v), z.coerce.number().int().positive().optional()) }).catch({});
const practiceArgs = z.object({ skill: z.string().trim().min(1).max(60), subject: subject.optional(), from_mistake: z.boolean().optional() });
const recordArgs = z.object({ source: z.enum(['homework', 'practice']), id: z.coerce.number().int(), answer: z.union([z.string(), z.number()]).transform(String).pipe(z.string().max(200)) }); // a number is fine; null is not an answer
const writingArgs = z.object({ text: z.string().trim(), kind: z.enum(['hanzi', 'word']) })
  .refine((a) => (a.kind === 'hanzi' ? /^[\u4e00-\u9fff]{1,4}$/ : /^[A-Za-z][A-Za-z'-]{0,24}$/).test(a.text), { message: 'text: 1–4 个汉字，或者一个英语单词' });

const toolError = (e: Error) =>
  ({ error: e.message.startsWith('出题失败') ? e.message : `工具出错了：${e.message}` });

const mistakesFor = (sheet: Sheet | undefined, learner: () => LearnerSummary, subj: Subject, fromMistake?: boolean) => {
  if (!fromMistake) return [];
  if (sheet) return problemsOf(sheet.items).filter((p) => !p.right).map(({ question, student, correct }) => ({ question, student, correct }));
  return learner().recentMistakes.filter((m) => m.subject === subj).slice(0, 5)
    .map(({ question, student, correct }) => ({ question, student, correct }));
};

export const makeTools = (d: ToolDeps) => {
  let epoch = 0; // invalidate async tools when a sheet is replaced or the relay closes
  let practiceEpoch = 0; // invalidate in-flight note picks when a new practice set opens
  let guide: ReturnType<typeof mathVoice> | undefined;
  let sheet: Sheet | undefined;
  let practice: PracticeState | undefined;

  const flush = () => {
    epoch += 1;
    const done = sheet;
    sheet = undefined;
    const list = done ? sheetAttempts(done) : [];
    if (done && list.length) d.save(list, sheetOccurrences(done));
  };
  const showSheet = (s: Sheet) =>
    d.show({ type: 'show', view: 'sheet', subject: s.subject, title: s.title, rightOptions: s.rightOptions, notes: s.notes ?? [], items: s.items, pending: [...pendingIds(s)] });

  // Wrong / blank items are explained while she confirms her readings; a newer sheet drops a late answer.
  const explainLater = (s: Sheet) => {
    const needs = explainNeeds(s);
    const explain = d.explain;
    if (!explain || !needs.length) return;
    Promise.resolve().then(() => explain(s.subject, needs.map((x) => x.input), s.worksheetId)) // a missing key throws synchronously
      .then((exps) => { if (sheet?.worksheetId === s.worksheetId) sheet = withSheetExplanations(sheet, needs.map((x) => x.id), exps, needs.map((x) => x.input.student)); })
      .catch(() => undefined); // the voice model explains by itself (persona)
  };

  // A graded photo becomes the session's sheet; the previous sheet is saved first (one check per photo).
  const load = (raw: unknown) => {
    const reply = photoReply.safeParse(raw);
    if (!reply.success) return { error: '照片批改的结果看不懂，请她再拍一次。' };
    if (!reply.data.ok) return { error: NO_PHOTO[reply.data.reason] ?? `这次没批改成：${reply.data.reason}` };
    flush();
    const s = newSheet(reply.data.sheet as Parameters<typeof newSheet>[0]);
    sheet = s;
    guide = s.subject === 'math' ? mathVoice(s.items.map(i => ({
      sentence: i.question, meaning: i.translation, check: i.check, label: String(i.n),
    }))) : undefined;
    showSheet(s);
    explainLater(s);
    return { voice: sheetForVoice(s), opener: sheetOpener(s) };
  };

  const checkHomework = async (callId: string) => {
    const said = optionSaid(d.heard?.() ?? '', sheet?.items, practice?.set);
    if (said) return notARequest(said); // F7: "Take a photo." is her answer to the open question
    const r = load(await d.askBrowser(callId, 'check_homework'));
    return 'error' in r ? r : r.voice;
  };

  // F6 (D45): a photo taken during the chat starts a new conversation about it; the practice set of the old one ends.
  const newPhoto = (raw: unknown) => {
    const r = load(raw);
    if (!('error' in r)) practice = undefined;
    return r;
  };

  const makePracticeTool = async (args: z.infer<typeof practiceArgs>) => {
    const started = epoch;
    const subj = args.subject ?? sheet?.subject ?? 'math';
    const mistakes = mistakesFor(sheet, d.learner, subj, args.from_mistake);
    const set = await d.practice({ subject: subj, skill: args.skill, ...(mistakes.length ? { mistakes } : {}) })
      .catch((e: Error) => { throw new Error(`出题失败了：${e.message}`); });
    if (started !== epoch) return { error: '这次调用已经结束。' };
    practiceEpoch += 1;
    practice = startPractice(set);
    d.show({ type: 'show', view: 'practice', set });
    return practiceForVoice(set);
  };

  const makeVideo = async ({ topic }: z.infer<typeof videoArgs>) => {
    const started = epoch;
    if (!d.video) return { error: VIDEO_OFF };
    const task = await d.video(topic).catch((e: Error) => (e.message === 'video_off' ? 'off' as const : null));
    if (started !== epoch) return { error: '这次调用已经结束。' };
    if (task === 'off') return { error: VIDEO_OFF };
    if (!task) return { error: '视频这次没做成。先用积木或手指演示一下吧。' };
    d.show({ type: 'show', view: 'video', topic, task });
    return { started: true, status: task.status, next: '视频正在制作，要等几分钟，做好会出现在屏幕上。先接着学，不用等它。' };
  };

  // The item's own answer key or printed choices are always answers, however they sound ("How are you?", "第二步").
  const matchesItem = (args: z.infer<typeof recordArgs>) => {
    if (args.source === 'homework') {
      const it = sheet?.items[args.id - 1];
      return Boolean(it && (answerKeyMatch(args.answer, it.correct_answer, acceptedOf(it)) || optionIndex(args.answer, it.options ?? []) >= 0));
    }
    const it = practice?.set.items[args.id - 1];
    return Boolean(it && (answerKeyMatch(args.answer, it.answer) || optionIndex(args.answer, it.choices) >= 0));
  };

  const record = async (args: z.infer<typeof recordArgs>) => {
    if (!args.answer.trim() || (!matchesItem(args) && (isHelpQuestion(args.answer) || isRecordHelp(args.answer)))) return NOT_AN_ANSWER;
    if (args.source === 'practice') {
      const r = answerPractice(practice, args.id, args.answer);
      if (r.attempt) d.save([r.attempt]);
      practice = r.state;
      d.show({ type: 'show', view: 'practiceMark', id: args.id, verdict: r.verdict });
      const res = await withPracticeNotes(r.verdict, practice, args.id, () => epoch + practiceEpoch, d.notes);
      return res !== r.verdict && 'notes' in res ? withPlain(res, r.verdict) : res;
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
      case 'make_video': return withArgs(videoArgs, c.args, makeVideo);
      case 'read_sheet_text': return sheetText(sheet, sheetTextArgs.parse(c.args ?? {}).n);
      case 'get_method': return runTalkMethod(c.args, sheet, practice, () => epoch + practiceEpoch, d.notes);
      case 'get_learner_summary': return summaryForVoice(d.learner());
      case 'record_attempt': return withArgs(recordArgs, c.args, record);
      case 'show_writing': return withArgs(writingArgs, c.args, (a) => {
        d.show({ type: 'show', view: 'writing', kind: a.kind, text: a.text });
        return { shown: true, next: WRITING_NEXT[a.kind] };
      });
      default: return { error: `unknown tool ${c.name}` };
    }
  };

  const safe = (c: ToolCall) => runOne(c).catch(toolError);

  return {
    guide: (text: string) => practice ? undefined : guide?.(text),
    run: (calls: readonly ToolCall[]): Promise<ToolOutput[]> =>
      Promise.all(calls.map(async (c) => toToolOutput(c.callId, await safe(c)))), // H2 (R70)
    flush,
    newPhoto,
  };
};
