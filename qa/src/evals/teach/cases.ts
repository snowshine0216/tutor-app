// Loader and deterministic child-like scripted turn generator for the 14 questions / 28 talks (SPEC §5).
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { Entry, TeachItem, TeachNote } from '@tutor/shared';
import type { LoadedTeachCases, TeachCaseSpec, TeachTalkSpec } from './types';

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
  ...n, pitfalls: n.pitfalls ?? '', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-01', updated: 1,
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

export { scriptedChildTurns } from './scripted-child';
