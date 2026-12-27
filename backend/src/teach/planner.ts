// Planner I/O: one call to write the teaching plan, one retry if checks fail, then fall back to written explanation.
import { z } from 'zod';
import { planProblems, type TeachItem, type TeachPlan } from '@tutor/shared';
import { callOnce, type BrainDeps } from '../brain/call';
import { extractJson } from '../brain/parse';
import { plannerPrompt } from './prompts';

const stepCheckSchema = z.union([
  z.object({ kind: z.literal('calc'), expr: z.string().min(1), expected: z.union([z.number(), z.enum(['>', '<', '='])]) }),
  z.object({ kind: z.literal('accepted'), accepted: z.array(z.string().trim().min(1)).min(1), wrong: z.array(z.string().trim().min(1)).optional() }),
]);

const stepSchema = z.object({
  goal: z.string().trim().min(1),
  question: z.string().trim().min(1),
  check: stepCheckSchema,
  hint: z.string().trim().min(1),
  hintCheck: stepCheckSchema,
  together: z.string().trim().min(1),
  questionZh: z.string().trim().min(1).optional(),
  hintZh: z.string().trim().min(1).optional(),
  togetherZh: z.string().trim().min(1).optional(),
});

const planSchema = z.object({
  whyWrong: z.string().trim().min(1),
  noteFits: z.boolean(),
  noteId: z.number().int().positive().nullable(),
  steps: z.array(stepSchema).min(1).max(8),
  closingQuestion: z.string().trim().min(1),
});

const parsePlan = (raw: string): TeachPlan => planSchema.parse(extractJson(raw));

type PlanResult =
  | { ok: true; plan: TeachPlan; attempts: number }
  | { ok: false; fallback: 'written'; problems: string[]; attempts: number };

const attemptPlan = async (d: BrainDeps, item: TeachItem, priorProblems: string[], attempt: number): Promise<PlanResult> => {
  try {
    const plan = await callOnce(d, { prompt: plannerPrompt(item, priorProblems, d.profile) }, { purpose: 'teach-plan', ref: item.id }, parsePlan);
    const problems = planProblems(plan, item, d.profile?.pack.numberRule);
    if (!problems.length) return { ok: true, plan, attempts: attempt };
    return { ok: false, fallback: 'written', problems, attempts: attempt };
  } catch (e) {
    return { ok: false, fallback: 'written', problems: [(e as Error).message || 'unreadable plan'], attempts: attempt };
  }
};

export const createPlan = async (d: BrainDeps, item: TeachItem): Promise<PlanResult> => {
  const first = await attemptPlan(d, item, [], 1);
  if (first.ok) return first;
  return attemptPlan(d, item, first.problems, 2);
};
