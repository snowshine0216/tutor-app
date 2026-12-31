// Pure: did the right note reach the prompt? The case schema, the keyword scoring and the bar of retrieval (F08).
import { z } from 'zod';
import { SUBJECTS, type Entry } from '@tutor/shared';
import { chooseNotes } from '../../../backend/src/memory/notes';

const id = z.union([z.string(), z.number()]).transform(String);
// `right`: every note is needed. `oneOf`: any one of them is, and it counts as one right note.
const oneOfProblem = ({ oneOf, right, alsoFine }: Record<'oneOf' | 'right' | 'alsoFine', string[]>, known: ReadonlySet<string>) =>
  oneOf.length > 0 && (new Set(oneOf).size < 2 || oneOf.some((n) => !known.has(n) || right.includes(n) || alsoFine.includes(n)));

const rawSet = z.object({
  notes: z.array(z.object({
    id, subject: z.enum(SUBJECTS), topic: z.string(), note: z.string(), pitfalls: z.string().default(''),
    learnedOn: z.string().default(''), updated: z.number().default(0),
  })),
  cases: z.array(z.object({
    id: z.number(), subject: z.enum(SUBJECTS), question: z.string(), skill: z.string().optional(),
    right: z.array(id), alsoFine: z.array(id).default([]), oneOf: z.array(id).default([]),
  })).min(1),
});

export const setSchema = rawSet.superRefine(({ notes, cases }, ctx) => {
  const known = new Set(notes.map((n) => n.id));
  for (const c of cases.filter((x) => oneOfProblem(x, known))) {
    ctx.addIssue({ code: 'custom', message: `case ${c.id}: oneOf needs two or more known notes, none in right or alsoFine` });
  }
});
export type CaseSet = z.input<typeof setSchema>;
export type ParsedSet = z.output<typeof setSchema>;
export type Case = ParsedSet['cases'][number];

// Nothing fits only when a case has no right, oneOf or also-fine notes: with also-fine ones, a note or none passes.
const scoreCase = (c: Case, got: string[]) => {
  const none = !c.right.length && !c.oneOf.length && !c.alsoFine.length;
  const allowed = [...c.right, ...c.oneOf, ...c.alsoFine];
  return {
    id: c.id,
    right: c.right.length + Number(c.oneOf.length > 0),
    found: c.right.filter((r) => got.includes(r)).length + Number(c.oneOf.some((r) => got.includes(r))),
    unrelated: got.filter((g) => !allowed.includes(g)).length,
    none: Number(none),
    nothing: Number(none && !got.length),
  };
};

/** The case file's notes as app entries: the app's ids are numbers, so a note's id is its position plus one. */
export const entriesOf = ({ notes }: ParsedSet): Entry[] => notes.map((n, i) => ({ ...n, id: i + 1, state: 'learned', grade: '一年级', semester: '上半学期', term: '一年级 上半学期' }));

/** The score of the note ids each case received, in the order of the cases. */
export const scoreGot = (cases: readonly Case[], got: readonly string[][]) => {
  const rows = cases.map((c, i) => scoreCase(c, got[i] ?? []));
  const sum = (key: 'right' | 'found' | 'unrelated' | 'none' | 'nothing') => rows.reduce((a, r) => a + r[key], 0);
  const failing = rows.filter((r) => r.found < r.right || r.unrelated || r.nothing < r.none).map((r) => r.id);
  return { cases: rows.length, right: sum('right'), found: sum('found'), unrelated: sum('unrelated'), none: sum('none'), nothing: sum('nothing'), failing };
};

/** The keyword search on its own: what an explanation gets when the pick fails. */
export const scoreSet = (input: CaseSet, withSkill: boolean) => {
  const set = setSchema.parse(input);
  const entries = entriesOf(set);
  return scoreGot(set.cases, set.cases.map((c) => chooseNotes(entries, { subject: c.subject, question: c.question, skill: withSkill ? c.skill : undefined })
    .notes.map((n) => set.notes[n.id - 1].id)));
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
