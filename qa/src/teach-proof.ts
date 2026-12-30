// T149: what a teaching-talk replay must show to count as evidence. Every recorded talk and reader reply once, inside
// the limits the eval's own exit code uses, checked on the rows rather than the report's summary.
import { z } from 'zod';
import { failedChecks, readerFloorProblems, unplannedProblems } from './evals/teach/limits';
import { CHECK_NAMES, type CheckedTalk } from './evals/teach/types';

export const teachInput = 'qa/evals/teach/replies.json';

const recording = z.object({ talks: z.array(z.object({ id: z.string() })).min(1), reader: z.array(z.object({ reply: z.string() })).min(1) });
const talk = z.object({
  transcript: z.looseObject({ id: z.string(), caseId: z.string(), planProblems: z.array(z.string()).optional(), turns: z.array(z.looseObject({ role: z.string() })) }),
  checks: z.record(z.enum(CHECK_NAMES), z.object({ status: z.enum(['pass', 'fail', 'unchecked']) })),
});
const report = z.object({ talks: z.array(talk), reader: z.array(z.object({ reply: z.string(), right: z.boolean(), counted: z.boolean() })) });
type Reader = z.infer<typeof report>['reader'];

const sameOnce = (want: readonly string[], got: readonly string[]) =>
  want.length === got.length && new Set(got).size === got.length && got.every((id) => want.includes(id));

const readerOk = (rows: Reader) =>
  !rows.some((r) => r.counted && !r.right) && !readerFloorProblems(rows.filter((r) => r.counted).length).length;

export const teachComplete = (expected: unknown, value: unknown): boolean => {
  const want = recording.safeParse(expected);
  const got = report.safeParse(value);
  if (!want.success || !got.success) return false;
  const talks = got.data.talks as unknown as CheckedTalk[];
  return sameOnce(want.data.talks.map((t) => t.id), talks.map((t) => t.transcript.id))
    && sameOnce(want.data.reader.map((r) => r.reply), got.data.reader.map((r) => r.reply))
    && talks.every((t) => !failedChecks(t).length) && !unplannedProblems(talks).length && readerOk(got.data.reader);
};
