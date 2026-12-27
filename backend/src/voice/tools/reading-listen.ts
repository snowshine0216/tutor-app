import { readingEnd, readingIntent, readingReceipt } from '../../brain/reading-followup';
import { mathVoice } from '../../brain/math-reading';
import { questionAt } from '../../brain/reading-turn-rules';
import type { KeyedLesson } from '../../brain/reading';
import type { ToolCall } from '../seeduplex/events';
import type { ReadingKitOptions } from './reading';
import { AFFIRMATION, DECLINE, REREAD } from './reading-action';
import { meaningGuide, runVideoTool, spokenNextLine } from './reading-replies';
import { GET_METHOD_READING, runReadingMethod } from './reading-method';
import { toToolOutput } from './get-method';
import { batchAdvance, nextQuestionOf, normalizedOrder } from './reading-navigation';
import { MAKE_VIDEO } from './specs';

const NEXT_READING = { name: 'next_question', description: '自动模式：她明确说要看下一题时，切换到下一题并读原文。',
  parameters: { type: 'object', properties: {} } };

type Move = { nextN: number; speak: string };
type Outcome = { kind: 'advance' } & Move | { kind: 'reply'; speak: string } | { kind: 'continue' } | { kind: 'ignore' };

type ReadingState = {
  order: number[];
  auto: boolean;
  pending?: number;
  revision: number;
  lastMove?: { n: number; words: string };
};

const reset = (s: ReadingState) => { s.pending = undefined; s.revision++; s.lastMove = undefined; };

const directReply = (lesson: KeyedLesson, s: ReadingState, text: string, focus?: number) => {
  const q = questionAt(lesson, focus);
  const intent = readingIntent(text, q.options);
  if (intent === 'check') {
    s.pending = undefined;
    return readingReceipt(lesson.subject, 'check');
  }
  if (intent !== 'answer') return undefined;
  s.pending = s.auto && nextQuestionOf(lesson, s.order, q.n) ? q.n : undefined;
  return readingReceipt(lesson.subject, 'answer', s.pending !== undefined);
};

const advance = (lesson: KeyedLesson, s: ReadingState, text: string, focus?: number): Move | undefined => {
  const q = questionAt(lesson, focus);
  if (readingIntent(text, q.options) !== 'next' && !(s.auto && s.pending === q.n && AFFIRMATION.test(text))) return;
  const target = nextQuestionOf(lesson, s.order, q.n);
  if (!target) return;
  reset(s);
  s.lastMove = { n: target.n, words: text.trim() };
  return { nextN: target.n, speak: spokenNextLine(target, lesson.subject) };
};

const say = (speak: string): Outcome => ({ kind: 'reply', speak });

const resolve = (lesson: KeyedLesson, s: ReadingState, guide: (text: string, n: number) => string | undefined,
  text: string, focus?: number): Outcome => {
  const q = questionAt(lesson, focus);
  const repeated = s.lastMove?.n === q.n && s.lastMove.words === text.trim();
  s.lastMove = undefined;
  if (repeated) return { kind: 'ignore' };
  const move = advance(lesson, s, text, q.n);
  if (move) return { kind: 'advance', ...move };
  if (REREAD.test(text) && readingIntent(text, q.options) === 'help') return say(spokenNextLine(q, lesson.subject));
  if (readingIntent(text, q.options) === 'next') return say(readingEnd(lesson.subject));
  if (s.pending === q.n && DECLINE.test(text)) {
    s.pending = undefined;
    return say(lesson.subject === 'english' ? 'Okay, take your time.' : '好的，慢慢写。');
  }
  const reply = directReply(lesson, s, text, q.n);
  if (reply) return say(reply);
  s.pending = undefined;
  const help = guide(text, q.n);
  return help ? say(help) : { kind: 'continue' };
};

const runNext = (lesson: KeyedLesson, s: ReadingState, opts: ReadingKitOptions) => {
  const n = opts.focus?.() ?? s.order[0];
  const q = nextQuestionOf(lesson, s.order, n);
  if (s.pending !== n || !q) return { moved: false, next: '先停下来，等她准备好。' };
  reset(s);
  opts.onAdvance?.(q.n);
  opts.show?.({ type: 'show', view: 'nextQuestion', n: q.n });
  return { moved: true, n: q.n, label: q.label, sentence: q.sentence, options: q.options,
    next: '按纸上原文读题和选项，读完就停。' };
};

const toolsFor = (lesson: KeyedLesson, s: ReadingState, opts: ReadingKitOptions) => async (calls: readonly ToolCall[]) => {
  const moving = calls.some(c => c.name === 'next_question');
  const move = batchAdvance(() => opts.focus?.(), () => s.revision, () => runNext(lesson, s, opts));
  const one = async ({ callId, name, args }: ToolCall) => {
    if (name === 'next_question' && s.auto) return toToolOutput(callId, move());
    if (name === 'get_method') return toToolOutput(callId, await runReadingMethod(lesson, args, () => opts.focus?.(), moving ? undefined : opts.notes, true, opts.gradePack));
    if (name === 'make_video' && opts.video) return toToolOutput(callId, await runVideoTool(opts.video, opts.show, args));
    return toToolOutput(callId, { error: 'unknown tool' });
  };
  if (!moving) return Promise.all(calls.map(one));
  const result = [];
  for (const call of calls) result.push(await one(call));
  return result;
};

export const readOnlyKit = (lesson: KeyedLesson, opts: ReadingKitOptions) => {
  const s: ReadingState = { order: normalizedOrder(lesson, opts.order), auto: Boolean(opts.autoNext), revision: 0 };
  const mathGuide = lesson.subject === 'math' ? mathVoice(lesson.questions) : undefined;
  const guide = (text: string, focus?: number) => mathGuide?.(text, focus) ?? meaningGuide(questionAt(lesson, focus), text, true);
  return {
    specs: [GET_METHOD_READING, ...(s.auto ? [NEXT_READING] : []), ...(opts.video ? [MAKE_VIDEO] : [])],
    run: toolsFor(lesson, s, opts), guide,
    resolveTurn: (text: string, focus?: number) => resolve(lesson, s, guide, text, focus),
    autoAdvance: (text: string, focus?: number) => advance(lesson, s, text, focus),
    directAnswer: (text: string, focus?: number) => directReply(lesson, s, text, focus),
    setFocus: (_n: number) => reset(s),
    setAutoNext: (on: boolean) => { s.auto = on; if (!on) s.pending = undefined; },
    noteBotTurn: (_text: string, _focus?: number) => {},
    noteAudioDone: () => { s.lastMove = undefined; },
  };
};
