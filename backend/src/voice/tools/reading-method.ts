// T128 (N5, N6): 拍照读题 get_method spec, focus/turn staleness checks and wrong-answer attachment.
import { z } from 'zod';
import { questionAt, type KeyedLesson, type KeyedQuestion } from '../../brain/reading';
import { EMPTY_NOTES, type QuestionItem } from '../../memory/question-notes';
import type { ToolSpec } from '../seeduplex/events';
import { METHOD_DESC, methodResult, safeLoad, STALE_METHOD, withWrongNotes, type MethodResult, type NoteLookup, type VoiceNote } from './get-method';

export const STALE_FOCUS_NEXT = '孩子已经切到新的一题了，请只讲当前屏幕上这一题。';
const SUPERSEDED_NEXT = '这次调用已经过期了，不用回应它。';
const SUPERSEDED_METHOD: MethodResult = { stale: true, notes: [], next: SUPERSEDED_NEXT };

export const GET_METHOD_READING: ToolSpec = {
  name: 'get_method',
  description: METHOD_DESC,
  parameters: {
    type: 'object',
    properties: { n: { type: 'integer', description: '第几道：lesson.questions 里的 n，不是 label（纸上的题号）；不填就是屏幕上正在看的题' } },
  },
};

export const readingNoteItem = (lesson: KeyedLesson, q: KeyedQuestion): QuestionItem => ({
  key: String(q.n), subject: lesson.subject, question: q.sentence, options: q.options,
});

const positiveInt = z.union([z.number().int().positive(), z.string().regex(/^[1-9]\d*$/).transform(Number)]);

const parseReadingN = (raw: unknown): { ok: true; n?: number } | { ok: false } => {
  if (!raw || typeof raw !== 'object' || !('n' in raw) || (raw as { n?: unknown }).n === undefined) {
    return { ok: true, n: undefined };
  }
  const parsed = positiveInt.safeParse((raw as { n: unknown }).n);
  return parsed.success ? { ok: true, n: parsed.data } : { ok: false };
};

const staleCheck = (next: string, n?: number) => ({ checked: false, stale: true, n, next });

export const runReadingMethod = async (
  lesson: KeyedLesson, raw: unknown, focus: () => number | undefined, load?: NoteLookup, turn?: () => number,
): Promise<MethodResult> => {
  const args = parseReadingN(raw);
  if (!args.ok) return methodResult(EMPTY_NOTES);
  const q = args.n === undefined ? questionAt(lesson, focus()) : lesson.questions.find((x) => x.n === args.n);
  if (!q) return methodResult(EMPTY_NOTES);
  const startedFocus = focus();
  const startedTurn = turn?.();
  const chosen = await safeLoad(load, readingNoteItem(lesson, q));
  if (turn && turn() !== startedTurn) return SUPERSEDED_METHOD;
  if (focus() !== startedFocus) return STALE_METHOD;
  return { ...methodResult(chosen), n: q.n };
};

/** For non-math wrong check_answer results, attach notes without returning stale verdicts after focus/turn moves. */
export const withReadingWrongNotes = async <T extends { checked?: boolean; right?: boolean; n?: number; next?: string }>(
  lesson: KeyedLesson, result: T, focus: (() => number | undefined) | undefined, load?: NoteLookup, turn?: () => number,
): Promise<T & { notes?: VoiceNote[] }> => {
  if (lesson.subject === 'math' || result.checked !== true || result.right !== false || !load) return result;
  const startedFocus = focus?.();
  const startedTurn = turn?.();
  const chosen = await safeLoad(load, readingNoteItem(lesson, questionAt(lesson, result.n)));
  if (turn && turn() !== startedTurn) return staleCheck(SUPERSEDED_NEXT, focus?.()) as unknown as T;
  if (focus?.() !== startedFocus) return staleCheck(STALE_FOCUS_NEXT, focus?.()) as unknown as T;
  return withWrongNotes(result as T & { next: string }, chosen);
};
