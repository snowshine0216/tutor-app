// The correction guards of a grade request (spec section 3, PROOF): recomputed from the candidate commit's sources,
// compared with the reviewed base and proven from the run's own rows and check records.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { SourceFile } from '../checks/types';
import type { TestRow } from '../evidence';
import { gradeBytes } from '../grade';
import { changesText } from './compare';
import { judgeCandidate } from './judge';
import { correctionsReport, type CorrectionsReport } from './report';
import type { Guard } from './types';

export type Sources = { candidate: readonly SourceFile[]; base: readonly SourceFile[] | undefined };

const text = z.string().trim().min(1);
const count = z.number().int().nonnegative();
const checksSchema = z.array(z.object({ id: text, status: text })).min(1);
const recordedSchema = z.object({
  rows: z.number().int().positive(), groups: count, members: count, problems: z.array(text).length(0),
  outcomes: z.array(z.object({ key: text, status: z.literal('passed') })),
});

const summary = (r: Pick<CorrectionsReport, 'rows' | 'groups' | 'members'> & { outcomes: readonly { key: string }[] }) =>
  JSON.stringify([r.rows, r.groups, r.members, r.outcomes.map((o) => o.key).sort()]);

const inventory = (guards: readonly Guard[], candidate: readonly SourceFile[]): string => {
  const sorted = [...guards].sort((a, b) => a.key.localeCompare(b.key));
  return createHash('sha256').update(gradeBytes({ guards: sorted, changes: changesText(candidate) ?? '' })).digest('hex');
};

const refuse = (problems: readonly string[]) => {
  if (problems.length) throw new Error(`invalid corrections proof: ${problems.join('; ')}`);
};

/** Returns the digest of the guard inventory; throws unless every key is proven and the run recorded the same. */
export const proveForGrade = (sources: Sources, tests: readonly TestRow[], checksBytes: Buffer, recordedBytes: Buffer): string => {
  const judged = judgeCandidate(sources.base, sources.candidate);
  refuse(judged.problems);
  const checks = checksSchema.parse(JSON.parse(checksBytes.toString()));
  const now = correctionsReport(judged.candidate, tests, checks);
  refuse([...now.problems, ...checks.filter((c) => c.status !== 'passed').map((c) => `check ${c.id} ${c.status}`)]);
  const nonpassing = tests.find((row) => row.status !== 'passed');
  if (nonpassing) throw new Error(`test "${nonpassing.name}" in ${nonpassing.file} did not pass: ${nonpassing.status}`);
  const recorded = recordedSchema.parse(JSON.parse(recordedBytes.toString()));
  if (summary(recorded) !== summary(now)) throw new Error('corrections summary mismatch');
  return inventory(judged.candidate.guards, sources.candidate);
};
