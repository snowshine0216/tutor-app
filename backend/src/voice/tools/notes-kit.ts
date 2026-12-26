// The reading voice tools for a page with study notes and no questions (T143): nothing to grade, save or move to.
import { notesOnlyReply, type KeyedLesson } from '../../brain/reading';
import type { ToolCall } from '../seeduplex/events';
import { readingKit } from './reading';
import type { ToolOutput } from './runner';

type Kit = ReturnType<typeof readingKit>;
const nothing = () => undefined;

const notesKit = (subject: KeyedLesson['subject']): Kit => ({
  setAutoNext: nothing, setFocus: nothing, noteBotTurn: nothing, noteAudioDone: nothing,
  resolveTurn: () => ({ kind: 'continue' }),
  guide: nothing, autoAdvance: nothing, directAnswer: nothing,
  specs: [],
  run: async (calls: readonly ToolCall[]): Promise<ToolOutput[]> =>
    calls.map(({ callId }) => ({ callId, output: { checked: false, not_an_answer: true, next: notesOnlyReply(subject) } })),
});

export const kitFor = (lesson: KeyedLesson, opts: Parameters<typeof readingKit>[1]): Kit =>
  (lesson.questions.length ? readingKit(lesson, opts) : notesKit(lesson.subject));
