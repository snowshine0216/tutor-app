import { mathSubject } from './math-reading';
import { stampOccurrences, verifyItem, type GradedItem, type StudyPoint, type Subject } from '@tutor/shared';
import { callAndParse, FriendlyError, newId, type BrainDeps } from './call';
import { gradePrompt, regradePrompt, type GradeSubject, type RegradeInput } from './prompts';
import { parseGradeValue, parseRegrade, type GradeReply, type RegradeResult } from './parse';
import { cacheKey, type GradeCache } from './cache';
import { matchingItems, rightOptionsOf, withoutMatchingCopies } from './matching';
import { callPhoto } from './photo-call';
import type { ImageInput } from './types';

export type GradeResult = {
  worksheetId: string; subject: Subject; title: string; items: GradedItem[]; skipped: string[]; model: string; cached: boolean; rightOptions?: string[]; notes?: string[]; points?: StudyPoint[];
};
type GradeInput = { image: ImageInput; subject: GradeSubject; purpose?: string; worksheetId?: string; cache?: GradeCache };

const skippedItem = ({ n, part }: Pick<GradedItem, 'n' | 'part'>, index: number) =>
  `第${n ?? index + 1}题${part?.trim() ? `（${part.trim()}）` : ''}`;

const gradeContents = (reply: GradeReply, cutOff = false) => {
  const sections = reply.matching ?? [];
  const bad = reply.items.flatMap((it, i) => it.question.trim() ? [] : [skippedItem(it, i)]);
  const usable = reply.items.filter(it => it.question.trim());
  const matching = sections.map(section => ({ ...section, rows: section.rows.filter(row => row.left.trim()) }));
  const badMatches = sections.flatMap(section => section.rows.flatMap((row, i) => row.left.trim() ? [] : [skippedItem(row, i)]));
  const items = [...withoutMatchingCopies(usable, matching), ...matchingItems(matching, reply.subject)];
  const omitted = [...(reply.omitted ?? []), ...bad, ...badMatches];
  const notesOnly = !items.length && !omitted.length && Boolean(reply.points?.length);
  // Only a whole page is cached. Notes with a cut-off question are read again: the next try may see that question.
  const whole = !omitted.length && !cutOff && !(notesOnly && reply.skipped?.length);
  return { items, omitted, reply, whole, notesOnly };
};

const noItems = () => new FriendlyError('no_items', 'No questions found in the photo');

const fresh = (d: BrainDeps, input: GradeInput, prompt: string, worksheetId: string) =>
  callPhoto<ReturnType<typeof gradeContents>>(d, { prompt, images: [input.image] }, { purpose: input.purpose ?? 'grade', ref: worksheetId }, (raw, report, cutOff) => {
    const value = gradeContents(parseGradeValue(raw, Boolean(d.figures)), cutOff);
    if (value.omitted.length) report('grade_items_skipped');
    if (value.items.length || value.notesOnly) return { value };
    report('no_items');
    return { error: noItems() };
  });

// The steps of one question (算式 / 答) belong to one skill: the first step's. Only items with a part are steps —
// two sections may both start at "1." (same rule as problemsOf).
const isStep = (it: GradedItem) => it.n !== undefined && Boolean(it.part);
const unifySkills = (items: readonly GradedItem[]): GradedItem[] => {
  const first = new Map(items.filter((it) => isStep(it) && it.skill).toReversed().map((it) => [it.n, it.skill]));
  return items.map((it) => (isStep(it) && first.has(it.n) ? { ...it, skill: first.get(it.n) } : it));
};

export const gradePhoto = async (d: BrainDeps, input: GradeInput): Promise<GradeResult> => {
  const worksheetId = input.worksheetId ?? newId();
  const prompt = gradePrompt(input.subject, d.figures, d.profile);
  const key = input.cache && cacheKey({ image: input.image.base64, subject: input.subject, model: d.provider.model, effort: d.effort, prompt });
  const hit = key ? input.cache?.get(key) ?? null : null;
  const { reply, items, omitted, whole, notesOnly } = hit ? gradeContents(hit) : await fresh(d, input, prompt, worksheetId);
  if (!items.length && !notesOnly) throw noItems();
  const skipped = [...new Set([...(reply.skipped ?? []), ...omitted])];
  if (key && !hit && whole) input.cache?.put(key, reply, { model: d.provider.model, effort: d.effort, ts: d.now().getTime() });
  // Cached replies are re-verified too, so calculator fixes always apply.
  return {
    worksheetId, subject: input.subject === 'auto' ? mathSubject(reply.subject, items) : reply.subject,
    title: reply.title, items: stamped(d, unifySkills(items.map(verifyItem))), skipped, model: d.provider.model,
    cached: Boolean(hit), ...rightOptionsOf(reply),
    ...(reply.notes?.length ? { notes: reply.notes } : {}),
    ...(reply.points?.length ? { points: reply.points } : {}),
  };
};

// Occurrence ids exist only for the figure feature; without it the items are exactly what the model read.
const stamped = (d: BrainDeps, items: GradedItem[]): GradedItem[] => (d.figures ? stampOccurrences(items) : items);

// R64: every result carries the position it was sent with: the model's echo, else its place in the reply.
const withPositions = (items: readonly RegradeInput[], results: readonly RegradeResult[]): RegradeResult[] =>
  results.map(({ i: echoed, ...r }, k) => {
    const sent = items.map((it) => it.i);
    const i = echoed !== undefined && sent.includes(echoed) ? echoed : sent[k];
    return i === undefined ? r : { i, ...r };
  });

export const regrade = async (d: BrainDeps, input: { items: RegradeInput[]; worksheetId: string }): Promise<RegradeResult[]> =>
  withPositions(input.items, await callAndParse(d, { prompt: regradePrompt(input.items, d.profile) }, parseRegrade, { purpose: 'regrade', ref: input.worksheetId }));
