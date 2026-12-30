// T159 part 2: what a long-page replay must show to count as evidence. Every committed page once, every named check
// passed, zero problems, judged on the rows rather than the report's own summary.
import { z } from 'zod';

export const longPageInputs = { cases: 'qa/evals/long-page/cases.json', replies: 'qa/evals/long-page/replies.json' };
export const LONG_PAGE_CHECKS = [
  'order', 'sentences', 'options', 'no-invented', 'subject', 'calculator', 'not-cut-off', 'no-skipped',
] as const;

const committed = z.object({ sheets: z.array(z.object({ id: z.string() })).min(1) });
const passed = z.object({ ok: z.literal(true) });
const checks = z.object(Object.fromEntries(LONG_PAGE_CHECKS.map((name) => [name, passed])));
const report = z.object({
  pages: z.array(z.object({ id: z.string(), checks })),
  problems: z.array(z.unknown()).length(0),
});

const once = (want: readonly string[], got: readonly string[]) =>
  want.length === got.length && new Set(got).size === got.length && got.every((id) => want.includes(id));

export const longPageComplete = (expected: unknown, value: unknown): boolean => {
  const want = committed.safeParse(expected);
  const got = report.safeParse(value);
  if (!want.success || !got.success) return false;
  return once(want.data.sheets.map((s) => s.id), got.data.pages.map((p) => p.id));
};
