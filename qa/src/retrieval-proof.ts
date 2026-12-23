// F08: what a retrieval report must show to count as evidence. Every made-up case in every repeat, with the notes
// its committed reply names, checked against the committed cases and replies rather than the report's own summary.
import { z } from 'zod';

/** How often each case is recorded. Fixed here, so a recording that lost a repeat cannot set its own count. */
export const RETRIEVAL_REPEATS = 3;
export const retrievalInputs = { cases: 'qa/evals/retrieval/cases.json', replies: 'qa/evals/retrieval/replies.json' };

const id = z.union([z.string(), z.number()]).transform(String);
const committed = z.object({
  cases: z.object({ notes: z.array(z.object({ id, subject: z.string() })), cases: z.array(z.object({ id: z.number(), subject: z.string() })).min(1) }),
  replies: z.array(z.object({ set: z.string(), repeat: z.number(), case: z.number(), calls: z.array(z.object({ text: z.string() })).min(1) })),
});
type Committed = z.infer<typeof committed>;
const none = z.array(z.unknown()).length(0);
const madeResult = z.object({
  set: z.literal('made-up'), repeat: z.number(), gaps: none, fellBack: none, unrecorded: none, unasked: none, differs: none,
  rows: z.array(z.object({ case: z.number(), got: z.array(z.string()) })),
});
type MadeResult = z.infer<typeof madeResult>;
const pick = z.object({ items: z.tuple([z.object({ notes: z.array(z.coerce.number()) })]).rest(z.unknown()) });

// The note ids the reply names, or undefined when it names none that can be read.
const named = (text: string, notes: Committed['cases']['notes']): string[] | undefined => {
  try {
    return pick.parse(JSON.parse(text)).items[0].notes.map((n) => notes[n - 1]?.id ?? `#${n}`);
  } catch {
    return undefined;
  }
};

type Asked = { notes: ReadonlyArray<{ subject: string }>; cases: ReadonlyArray<{ id: number; subject: string }> };
type Reply = { set: string; repeat: number; case: number; calls: readonly unknown[] };

const REPEATS = Array.from({ length: RETRIEVAL_REPEATS }, (_, i) => i + 1);

/** The records beyond one made-up record with one call per repeat of each case that is asked: another label, a removed
 *  case, a second record, another repeat, more calls. They prove nothing, so a committed recording must hold none. */
export const strayReplies = <R extends Reply>({ notes, cases }: Asked, replies: readonly R[]): R[] => {
  const asked = cases.filter((c) => notes.some((n) => n.subject === c.subject)).map((c) => c.id);
  const used = (r: R) => r.set === 'made-up' && asked.includes(r.case) && REPEATS.includes(r.repeat) && r.calls.length === 1;
  const same = (a: R, b: R) => a.set === b.set && a.repeat === b.repeat && a.case === b.case;
  return replies.filter((r, i) => !used(r) || replies.findIndex((m) => same(m, r)) !== i);
};

// A case with notes of its subject was asked and got what its reply names; any other case got nothing.
const rowsMatch = ({ cases: { notes, cases }, replies }: Committed, { repeat, rows }: MadeResult): boolean =>
  rows.length === cases.length && cases.every((c) => {
    const row = rows.find((r) => r.case === c.id);
    const reply = replies.find((r) => r.set === 'made-up' && r.repeat === repeat && r.case === c.id);
    const want = notes.some((n) => n.subject === c.subject) ? reply && named(reply.calls.at(-1)!.text, notes) : [];
    return Boolean(row && want) && JSON.stringify(row?.got) === JSON.stringify(want);
  });

export const retrievalComplete = (expected: unknown, results: unknown): boolean => {
  const input = committed.safeParse(expected);
  const list = z.array(z.looseObject({ set: z.string() })).safeParse(results);
  if (!input.success || !list.success) return false;
  const made = z.array(madeResult).length(RETRIEVAL_REPEATS).safeParse(list.data.filter((r) => r.set === 'made-up'));
  return made.success && !strayReplies(input.data.cases, input.data.replies).length && made.data.every((r, k) => r.repeat === k + 1 && rowsMatch(input.data, r));
};
