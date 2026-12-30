// Pure rules for the 拍照读题 question list (T159 part 1): row ordering, skipped placement,
// shared-stem previews, initial list/question mode, per-lesson seen marks and one-level whole-page backup.
import type { Lesson, LessonQuestion } from '@tutor/shared';
import type { FeatureResponse } from '../api';
import { emptyBindings, type Bindings, type Slot } from '../figure/binding';
import { keptValue, type Store } from '../keep';
import type { Photo } from '../photo';
import { pruneFollowUpInStore } from './followup-keep';
import { labelOf, wanted } from './steps';

export type QuestionRow =
  | { kind: 'question'; key: string; qIndex: number; n: number; label: string; preview: string }
  | { kind: 'skipped'; key: string; label: string };

export type SavedWholePage = {
  photo: Photo;
  lesson: Lesson & FeatureResponse;
  focus: string;
  figures: Bindings;
};

type InitialListView = {
  hasList: boolean;
  startInList: boolean;
  focusStep: number;
  focusRowKey: string | null;
};

const WORD_CHAR = /[A-Za-z0-9]/;
const MIN_STEM = 4;
const PART_LABEL = /(\d+)\s*[（(]\s*\d+\s*[)）]/;

const cleanLabel = (raw: string, fallback: string) => raw.trim() || fallback;

export const labelNumbers = (label: string): number[] =>
  (label.match(/\d+/g) ?? []).map(Number);

export const compareLabelNums = (a: readonly number[], b: readonly number[]): number => {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;
  const limit = Math.min(a.length, b.length);
  for (let i = 0; i < limit; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
};

const parentNumber = (label: string): string | null => label.match(PART_LABEL)?.[1] ?? null;

const rawPrefixLen = (a: string, b: string): number => {
  const limit = Math.min(a.length, b.length);
  let i = 0;
  while (i < limit && a[i] === b[i]) i += 1;
  return i;
};

const snapBackWord = (text: string, k: number): number => {
  let at = k;
  const splitsWord = at < text.length && WORD_CHAR.test(text[at]);
  if (!splitsWord) return at;
  while (at > 0 && WORD_CHAR.test(text[at - 1])) at -= 1;
  return at;
};

const sameParent = (a: LessonQuestion | undefined, b: LessonQuestion): string | null => {
  if (!a) return null;
  const p = parentNumber(labelOf(b));
  return p && p === parentNumber(labelOf(a)) ? a.sentence.trim() : null;
};

const bestStemLen = (sentence: string, prevText: string | null, nextText: string | null): number => {
  const prevLen = prevText ? snapBackWord(sentence, rawPrefixLen(sentence, prevText)) : 0;
  const nextLen = nextText ? snapBackWord(sentence, rawPrefixLen(sentence, nextText)) : 0;
  return Math.max(prevLen, nextLen);
};

export const previewText = (q: LessonQuestion, prev?: LessonQuestion, next?: LessonQuestion): string => {
  const sentence = q.sentence.trim();
  const label = cleanLabel(labelOf(q), String(q.n));
  if (!sentence) return q.options.map((o) => o.trim()).find(Boolean) ?? `第 ${label} 题`;
  const stem = bestStemLen(sentence, sameParent(prev, q), sameParent(next, q));
  if (stem < MIN_STEM) return sentence;
  const rest = sentence.slice(stem).trimStart();
  return rest ? `…${rest}` : sentence;
};

const bucketIndex = (nums: readonly number[], qNums: readonly (readonly number[])[]): number => {
  if (nums.length === 0) return qNums.length;
  const found = qNums.findIndex((other) => other.length > 0 && compareLabelNums(nums, other) < 0);
  return found >= 0 ? found : qNums.length;
};

type IndexedSkipped = { key: string; label: string; nums: number[]; bucket: number };

const toSkipped = (questions: readonly LessonQuestion[], skipped: readonly string[]): IndexedSkipped[] => {
  const qNums = questions.map((q) => labelNumbers(cleanLabel(labelOf(q), String(q.n))));
  return skipped.map((raw, i) => {
    const label = cleanLabel(raw, '？');
    const nums = labelNumbers(label);
    return { key: `s:${i}`, label, nums, bucket: bucketIndex(nums, qNums) };
  });
};

const skippedInBucket = (items: readonly IndexedSkipped[], bucket: number): QuestionRow[] =>
  items
    .filter((item) => item.bucket === bucket)
    .sort((a, b) => compareLabelNums(a.nums, b.nums))
    .map(({ key, label }) => ({ kind: 'skipped', key, label }));

const questionRow = (questions: readonly LessonQuestion[], i: number): QuestionRow => {
  const q = questions[i];
  const label = cleanLabel(labelOf(q), String(q.n));
  return { kind: 'question', key: `q:${i}`, qIndex: i, n: q.n, label, preview: previewText(q, questions[i - 1], questions[i + 1]) };
};

export const buildQuestionRows = (lesson: Lesson): QuestionRow[] => {
  const skipped = toSkipped(lesson.questions, lesson.skipped ?? []);
  const beforeEach = lesson.questions.flatMap((_, i) => [
    ...skippedInBucket(skipped, i),
    questionRow(lesson.questions, i),
  ]);
  return [...beforeEach, ...skippedInBucket(skipped, lesson.questions.length)];
};

export const hasQuestionList = (lesson: Lesson): boolean => {
  const total = lesson.questions.length + (lesson.skipped?.length ?? 0);
  return !(total === 1 && lesson.questions.length === 1);
};

const pointCountOf = (lesson: Lesson): number =>
  lesson.subject === 'math' && lesson.questions.length > 0 ? 0 : (lesson.points?.length ?? 0);

export const initialListView = (lesson: Lesson, focus: string): InitialListView => {
  const hasList = hasQuestionList(lesson);
  if (!hasList) return { hasList: false, startInList: false, focusStep: 0, focusRowKey: 'q:0' };
  const target = wanted(lesson, focus);
  if (target >= 0) return { hasList: true, startInList: false, focusStep: pointCountOf(lesson), focusRowKey: `q:${target}` };
  return { hasList: true, startInList: true, focusStep: 0, focusRowKey: null };
};

export const initialStepIndex = (lesson: Lesson, focus: string): number =>
  initialListView(lesson, focus).focusStep;

export const markSeenIn = (map: Record<string, number[]>, lessonId: string, n: number): Record<string, number[]> => {
  if (!lessonId) return map;
  const current = map[lessonId] ?? [];
  if (current.includes(n)) return map;
  return { ...map, [lessonId]: [...current, n] };
};

export const wholePageBackup = (all: Store): SavedWholePage | null => {
  const existing = keptValue<SavedWholePage | null>(all, 'read.wholePage', null);
  if (existing) return existing;
  const photo = keptValue<Photo | null>(all, 'read.photo', null);
  const lesson = keptValue<(Lesson & FeatureResponse) | null>(all, 'read.lesson', null);
  if (!photo || !lesson) return null;
  return {
    photo,
    lesson,
    focus: keptValue<string>(all, 'read.focus', ''),
    figures: keptValue<Bindings>(all, 'read.figures', emptyBindings),
  };
};

const restoreSlot = (slot: Slot, live: Slot | undefined): Slot => {
  if (slot.status !== 'staging') return slot;
  if (live?.status === 'staged') return live;
  if (slot.region) return { ...slot, status: 'proposed', token: 0, ref: undefined, preview: undefined };
  return { ...slot, status: 'failed', ref: undefined, preview: undefined };
};

const restoreFigures = (all: Store, saved: Bindings): Bindings => {
  const current = keptValue<Bindings>(all, 'read.figures', emptyBindings);
  const sameScope = current.scope === saved.scope;
  const slots = Object.fromEntries(
    Object.entries(saved.slots).map(([key, slot]) => [key, restoreSlot(slot, sameScope ? current.slots[key] : undefined)]),
  );
  return { scope: saved.scope, slots };
};

export const restoreWholePage = (all: Store, saved: SavedWholePage): Store =>
  pruneFollowUpInStore({
    ...all,
    'read.photo': saved.photo,
    'read.lesson': saved.lesson,
    'read.focus': saved.focus,
    'read.figures': restoreFigures(all, saved.figures),
    'read.wholePage': null,
  }, [saved.lesson.id]);
