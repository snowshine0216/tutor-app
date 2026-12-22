// Pure: did the right note reach the prompt? Runs the real chooser on retrieval cases (F08). Free: no model calls.
import { z } from 'zod';
import { SUBJECTS, type Entry } from '@tutor/shared';
import { chooseNotes } from '../../../backend/src/memory/notes';

const id = z.union([z.string(), z.number()]).transform(String);
export const setSchema = z.object({
  notes: z.array(z.object({
    id, subject: z.enum(SUBJECTS), topic: z.string(), note: z.string(), pitfalls: z.string().default(''),
    learnedOn: z.string().default(''), updated: z.number().default(0),
  })),
  cases: z.array(z.object({
    id: z.number(), subject: z.enum(SUBJECTS), question: z.string(), skill: z.string().optional(),
    right: z.array(id), alsoFine: z.array(id).default([]),
  })).min(1),
});
export type CaseSet = z.input<typeof setSchema>;

const scoreCase = (c: z.output<typeof setSchema>['cases'][number], got: string[]) => ({
  id: c.id,
  right: c.right.length,
  found: c.right.filter((r) => got.includes(r)).length,
  unrelated: got.filter((g) => !c.right.includes(g) && !c.alsoFine.includes(g)).length,
  none: Number(!c.right.length),
  nothing: Number(!c.right.length && !got.length),
});

export const scoreSet = (set: CaseSet, withSkill: boolean) => {
  const { notes, cases } = setSchema.parse(set);
  const entries: Entry[] = notes.map((n, i) => ({ ...n, id: i + 1, state: 'learned' }));
  const rows = cases.map((c) => {
    const chosen = chooseNotes(entries, { subject: c.subject, question: c.question, skill: withSkill ? c.skill : undefined });
    return scoreCase(c, chosen.notes.map((n) => notes[n.id - 1].id));
  });
  const sum = (key: 'right' | 'found' | 'unrelated' | 'none' | 'nothing') => rows.reduce((a, r) => a + r[key], 0);
  const failing = rows.filter((r) => r.found < r.right || r.unrelated || r.nothing < r.none).map((r) => r.id);
  return { cases: rows.length, right: sum('right'), found: sum('found'), unrelated: sum('unrelated'), none: sum('none'), nothing: sum('nothing'), failing };
};
export type Score = ReturnType<typeof scoreSet>;

/** The parent's bar (2026-12-22) scaled to the set: per 10 cases one missed and one unrelated note; none means none. */
export const barGaps = (s: Score): string[] => {
  const allowed = Math.floor(s.cases / 10);
  return [
    ...(s.right - s.found > allowed ? [`missed ${s.right - s.found} right notes (at most ${allowed})`] : []),
    ...(s.unrelated > allowed ? [`added ${s.unrelated} unrelated notes (at most ${allowed})`] : []),
    ...(s.nothing < s.none ? [`returned a note for ${s.none - s.nothing} cases where nothing fits`] : []),
  ];
};

export const summaryLine = (label: string, s: Score) =>
  `${label}: right notes found ${s.found}/${s.right}, unrelated notes added ${s.unrelated}, nothing when nothing fits ${s.nothing}/${s.none}, `
  + `failing cases: ${s.failing.join(', ') || 'none'}`;
