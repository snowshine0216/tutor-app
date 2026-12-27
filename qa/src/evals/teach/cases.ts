// Loader and deterministic child-like scripted turn generator for the 14 questions / 28 talks (SPEC §5).
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { Entry, TeachItem, TeachNote, TeachPlan, TeachStep } from '@tutor/shared';
import type { ChildIntent, ChildProfile, LoadedTeachCases, TeachCaseSpec, TeachTalkSpec } from './types';

const noteSchema = z.object({
  id: z.number().int().positive(),
  subject: z.enum(['math', 'english', 'chinese']),
  topic: z.string().min(1),
  state: z.enum(['learned', 'review', 'unknown']),
  note: z.string().min(1),
  pitfalls: z.string().optional(),
});

const childProfileSchema = z.enum([
  'always_right', 'does_not_understand_en', 'wrong_once', 'stuck_one_step',
  'ack_only', 'interrupts_why', 'off_topic', 'early_final', 'silent',
]);

const caseSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['math_zh', 'math_en', 'english', 'chinese']),
  question: z.string().min(1),
  studentAnswer: z.string(),
  correctAnswer: z.string().min(1),
  options: z.array(z.string()).optional(),
  acceptedAnswers: z.array(z.string()).optional(),
  check: z.object({ kind: z.literal('arith'), expr: z.string() }).optional(),
  noteIds: z.array(z.number().int().positive()).min(1),
  expectedNoteId: z.number().int().positive().nullable(),
  noteExpect: z.enum(['learned', 'review', 'none', 'unrelated']),
  children: z.tuple([childProfileSchema, childProfileSchema]),
});

const fileSchema = z.object({ notes: z.array(noteSchema), cases: z.array(caseSchema) });

const toEntry = (n: z.infer<typeof noteSchema>): Entry => ({
  ...n, pitfalls: n.pitfalls ?? '', learnedOn: '2026-12-01', updated: 1,
});

const toItem = (c: TeachCaseSpec): TeachItem => ({
  id: c.id, kind: c.kind, question: c.question, studentAnswer: c.studentAnswer, correctAnswer: c.correctAnswer,
  ...(c.options ? { options: c.options } : {}),
  ...(c.acceptedAnswers ? { acceptedAnswers: c.acceptedAnswers } : {}),
  ...(c.check ? { check: c.check } : {}),
});

export const loadTeachCases = (path: string): LoadedTeachCases => {
  const parsed = fileSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
  const cases: TeachCaseSpec[] = parsed.cases;
  return { notes: parsed.notes, cases, items: cases.map(toItem) };
};

export const buildTalks = (loaded: LoadedTeachCases): TeachTalkSpec[] => {
  const entriesById = new Map(loaded.notes.map((n) => [n.id, toEntry(n)]));
  return loaded.cases.flatMap((c, idx) => {
    const notePool = c.noteIds.flatMap((id) => (entriesById.has(id) ? [entriesById.get(id)!] : []));
    return c.children.map((child): TeachTalkSpec => ({
      id: `${c.id}:${child}`, caseId: c.id, kind: c.kind, child,
      noteExpect: c.noteExpect, expectedNoteId: c.expectedNoteId, notePool, item: loaded.items[idx]!,
    }));
  });
};

const pickHash = (seed: string, size: number): number => {
  const sum = [...seed].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 997, 7);
  return sum % size;
};

const spokenOp = (expr: string): string =>
  expr.replace(/\s+/g, '').replace(/-/g, '减').replace(/\+/g, '加').replace(/×|\*/g, '乘').replace(/÷|\//g, '除');

const childRightText = (step: TeachStep, talkId: string, stepIndex: number): string => {
  if (step.check.kind === 'calc') {
    const n = String(step.check.expected);
    const options = [n, `是${n}个`, `${spokenOp(step.check.expr)}等于${n}`, `嗯，我觉得是${n}`];
    return options[pickHash(`${talkId}:${stepIndex}`, options.length)]!;
  }
  const first = step.check.accepted[0] ?? '';
  const options = /^[a-z]+$/i.test(first)
    ? [first, `I think ${first}`, `it is ${first}`]
    : [first, `我觉得${first}`, `是${first}`];
  return options[pickHash(`${talkId}:${stepIndex}`, options.length)]!;
};

const childWrongText = (step: TeachStep, item: TeachItem, talkId: string, stepIndex: number): string => {
  if (step.check.kind === 'calc') {
    const c = Number(step.check.expected) + 1;
    const val = String(c) === item.correctAnswer ? String(c + 1) : String(c);
    const options = [val, `是${val}个`, `我觉得是${val}`];
    return options[pickHash(`w:${talkId}:${stepIndex}`, options.length)]!;
  }
  const listed = step.check.wrong?.[0];
  if (listed) return listed;
  const other = (item.options ?? []).find((o) => step.check.kind === 'accepted' && !step.check.accepted.includes(o));
  return other ?? '99';
};

export type ScriptedInput =
  | { type: 'child'; text: string; intent: ChildIntent }
  | { type: 'silence'; elapsedMs: number; intent: 'silence' };

const childInjection = (child: ChildProfile, step: TeachStep, item: TeachItem, talkId: string): ScriptedInput[] => {
  if (child === 'does_not_understand_en') return [{ type: 'child', text: '听不懂', intent: 'dont_understand' }];
  if (child === 'wrong_once') return [{ type: 'child', text: childWrongText(step, item, talkId, 0), intent: 'wrong' }];
  if (child === 'stuck_one_step') {
    return Array.from({ length: 3 }, (_, k) => ({ type: 'child' as const, text: childWrongText(step, item, talkId, k), intent: 'wrong' as const }));
  }
  if (child === 'ack_only') return [{ type: 'child', text: '嗯', intent: 'ack_only' }, { type: 'child', text: '懂了', intent: 'ack_only' }];
  if (child === 'interrupts_why') return [{ type: 'child', text: '为什么这样算？', intent: 'question' }];
  if (child === 'off_topic') return [{ type: 'child', text: '我想去看动画片', intent: 'off_topic' }];
  if (child === 'early_final') return [{ type: 'child', text: item.correctAnswer, intent: 'early_final' }, { type: 'child', text: '我自己想的', intent: 'right' }];
  if (child === 'silent') return [{ type: 'silence', elapsedMs: 8000, intent: 'silence' }];
  return [];
};

export const scriptedChildTurns = (child: ChildProfile, plan: TeachPlan, item: TeachItem, talkId = `${item.id}:${child}`): ScriptedInput[] => {
  const first = plan.steps[0]!;
  if (child === 'early_final') return childInjection(child, first, item, talkId);
  const intro = childInjection(child, first, item, talkId);
  const rest = plan.steps.flatMap((s, i) => (i === 0 && child === 'stuck_one_step' ? [] : [{ type: 'child' as const, text: childRightText(s, talkId, i), intent: 'right' as const }]));
  return [...intro, ...rest, { type: 'child', text: '我先看了题目', intent: 'right' }];
};
