// T190: what an understand replay must show to count as evidence. Every committed question once, every check passed and
// every page read, judged on the rows rather than the report's own summary.
import { z } from 'zod';

export const understandInputs = { cases: 'qa/evals/understand/cases.json', replies: 'qa/evals/understand/replies.json' };

const ids = z.array(z.object({ id: z.string(), cases: z.array(z.object({ id: z.string() })).min(1) })).min(1);
const committed = z.object({ sheets: ids });
const passed = z.object({ ok: z.literal(true) });
const CHECKS = [
  'key-words', 'opening-words', 'no-repeat-prev', 'no-answer',
  'no-wrong-sum', 'whole-meaning', 'no-fallback', 'turn-limit',
] as const;
const checks = z.object(Object.fromEntries(CHECKS.map((name) => [name, passed])));
const report = z.object({
  photo: z.array(z.object({ id: z.string(), found: z.literal(4) })),
  cases: z.array(z.object({ item: z.object({ id: z.string() }), checks })),
  problems: z.array(z.unknown()).length(0),
});

const once = (want: readonly string[], got: readonly string[]) =>
  want.length === got.length && new Set(got).size === got.length && got.every((id) => want.includes(id));

export const understandComplete = (expected: unknown, value: unknown): boolean => {
  const want = committed.safeParse(expected);
  const got = report.safeParse(value);
  if (!want.success || !got.success) return false;
  const { sheets } = want.data;
  return once(sheets.map((s) => s.id), got.data.photo.map((p) => p.id))
    && once(sheets.flatMap((s) => s.cases.map((c) => c.id)), got.data.cases.map((c) => c.item.id));
};
