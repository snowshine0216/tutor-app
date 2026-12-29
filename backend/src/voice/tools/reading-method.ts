// T128 (N5, N6): 拍照读题 get_method spec, focus staleness check and wrong-answer attachment.
import { z } from 'zod';
import type { GradePack } from '@tutor/shared';
import type { KeyedLesson, KeyedQuestion } from '../../brain/reading';
import { findQuestion } from '../../brain/reading-turn-rules';
import { EMPTY_NOTES, type QuestionItem } from '../../memory/question-notes';
import type { ToolSpec } from '../seeduplex/events';
import { METHOD_DESC, methodResult, safeLoad, STALE_METHOD, withWrongNotes, type MethodResult, type NoteLookup, type VoiceNote } from './get-method';

export const STALE_FOCUS_NEXT = '孩子已经切到新的一题了，请只讲当前屏幕上这一题。';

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
  lesson: KeyedLesson, raw: unknown, focus: () => number | undefined, load?: NoteLookup, readingOnly = false, pack?: GradePack,
): Promise<MethodResult> => {
  const args = parseReadingN(raw);
  if (!args.ok) return methodResult(EMPTY_NOTES, pack);
  const q = args.n === undefined ? findQuestion(lesson, focus()) : lesson.questions.find((x) => x.n === args.n);
  if (!q) return methodResult(EMPTY_NOTES, pack);
  const startedFocus = focus();
  const chosen = await safeLoad(load, readingNoteItem(lesson, q));
  if (focus() !== startedFocus) return STALE_METHOD;
  const result = methodResult(chosen, pack);
  return { ...result, n: q.n, ...(readingOnly ? { next: result.next + '只给一个小提示，不核对也不透露答案。' } : {}) };
};

/** For non-math wrong check_answer results, attach notes without returning stale verdicts after focus moves. */
export const withReadingWrongNotes = async <T extends { checked?: boolean; right?: boolean; n?: number; next?: string }>(
  lesson: KeyedLesson, result: T, focus: (() => number | undefined) | undefined, load?: NoteLookup,
): Promise<T & { notes?: VoiceNote[] }> => {
  if (lesson.subject === 'math' || result.checked !== true || result.right !== false || !load) return result;
  const q = findQuestion(lesson, result.n);
  if (!q) return result;
  const startedFocus = focus?.();
  const chosen = await safeLoad(load, readingNoteItem(lesson, q));
  if (focus?.() !== startedFocus) return staleCheck(STALE_FOCUS_NEXT, focus?.()) as unknown as T;
  return withWrongNotes(result as T & { next: string }, chosen);
};
