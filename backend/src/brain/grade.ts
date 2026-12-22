import { mathSubject } from './math-reading';
import { stampOccurrences, verifyItem, type GradedItem, type Subject } from '@tutor/shared';
import { callAndParse, FriendlyError, newId, type BrainDeps } from './call';
import { gradePrompt, regradePrompt, type GradeSubject, type RegradeInput } from './prompts';
import { parseGrade, parseRegrade, type GradeReply, type RegradeResult } from './parse';
import { cacheKey, type GradeCache } from './cache';
import { matchingItems, rightOptionsOf, withoutMatchingCopies } from './matching';
import type { ImageInput } from './types';

export type GradeResult = {
  worksheetId: string; subject: Subject; title: string; items: GradedItem[]; skipped: string[]; model: string; cached: boolean; rightOptions?: string[]; notes?: string[];
};
type GradeInput = { image: ImageInput; subject: GradeSubject; purpose?: string; worksheetId?: string; cache?: GradeCache };

const parseReadableGrade = (figures: boolean) => (raw: string): GradeReply => {
  const reply = parseGrade(raw, figures);
  if (reply.items.some((item) => !item.question.trim())) throw new Error('A graded item has no readable question');
  return reply;
};

const fresh = async (d: BrainDeps, input: GradeInput, prompt: string, worksheetId: string): Promise<GradeReply> =>
  callAndParse(d, { prompt, images: [input.image] }, parseReadableGrade(Boolean(d.figures)), { purpose: input.purpose ?? 'grade', ref: worksheetId });

// The steps of one question (算式 / 答) belong to one skill: the first step's. Only items with a part are steps —
// two sections may both start at "1." (same rule as problemsOf).
const isStep = (it: GradedItem) => it.n !== undefined && Boolean(it.part);
const unifySkills = (items: readonly GradedItem[]): GradedItem[] => {
  const first = new Map(items.filter((it) => isStep(it) && it.skill).toReversed().map((it) => [it.n, it.skill]));
  return items.map((it) => (isStep(it) && first.has(it.n) ? { ...it, skill: first.get(it.n) } : it));
};

export const gradePhoto = async (d: BrainDeps, input: GradeInput): Promise<GradeResult> => {
  const worksheetId = input.worksheetId ?? newId();
  const prompt = gradePrompt(input.subject, d.figures);
  const key = input.cache && cacheKey({ image: input.image.base64, subject: input.subject, model: d.provider.model, effort: d.effort, prompt });
  const hit = key ? input.cache?.get(key) ?? null : null;
  const reply = hit ?? await fresh(d, input, prompt, worksheetId);
  const items = [...withoutMatchingCopies(reply.items, reply.matching ?? []), ...matchingItems(reply.matching ?? [], reply.subject)];
  if (items.some((item) => !item.question.trim())) throw new FriendlyError('unreadable', 'A graded item has no readable question');
  if (!items.length) throw new FriendlyError('no_items', 'No questions found in the photo');
  if (key && !hit) input.cache?.put(key, reply, { model: d.provider.model, effort: d.effort, ts: d.now().getTime() });
  // Cached replies are re-verified too, so calculator fixes always apply.
  return { worksheetId, subject: input.subject === 'auto' ? mathSubject(reply.subject, items) : reply.subject, title: reply.title, items: stamped(d, unifySkills(items.map(verifyItem))), skipped: reply.skipped ?? [], model: d.provider.model, cached: Boolean(hit), ...rightOptionsOf(reply), ...(reply.notes?.length ? { notes: reply.notes } : {}) };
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
  withPositions(input.items, await callAndParse(d, { prompt: regradePrompt(input.items) }, parseRegrade, { purpose: 'regrade', ref: input.worksheetId }));
