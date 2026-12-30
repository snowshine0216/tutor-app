// T148: what an explain replay must show to count as evidence. Every committed question once, and no failed check beyond
// the ones the parent accepted for this very recording, judged on the rows rather than the report's own summary.
import { z } from 'zod';
import { acceptedFor, openProblems } from './evals/explain/accepted';
import { explainExitProblems } from './evals/explain/limits';
import type { CheckedExplainCase } from './evals/explain/types';

export const explainInputs = {
  cases: 'qa/evals/explain/cases.json', replies: 'qa/evals/explain/replies.json', accepted: 'qa/evals/explain/accepted.json',
};
type Read = (path: string) => string | undefined;
export const explainExpected = (read: Read) => ({
  cases: JSON.parse(read(explainInputs.cases) ?? 'null') as unknown,
  accepted: acceptedFor(read(explainInputs.replies) ?? '', read(explainInputs.accepted)),
});

const committed = z.object({
  cases: z.object({ sheets: z.array(z.object({ cases: z.array(z.object({ id: z.string() })).min(1) })).min(1) }),
  accepted: z.array(z.string()),
});
const status = z.object({ ok: z.boolean(), detail: z.string().optional() });
const rows = z.array(z.object({
  item: z.object({ id: z.string() }),
  checks: z.object({ 'note-pick': status, 'calc-or-empty': status, 'learned-claim': status, 'hint-leak': status }),
}));

export const explainComplete = (expected: unknown, value: unknown): boolean => {
  const want = committed.safeParse(expected);
  const got = rows.safeParse(value);
  if (!want.success || !got.success) return false;
  const [ids, seen] = [want.data.cases.sheets.flatMap((s) => s.cases.map((c) => c.id)), got.data.map((r) => r.item.id)];
  const once = ids.length === seen.length && new Set(seen).size === seen.length && seen.every((id) => ids.includes(id));
  return once && !openProblems(explainExitProblems(got.data as unknown as CheckedExplainCase[]), want.data.accepted).length;
};
