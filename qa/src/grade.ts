// Pure trust boundary. A verdict is an unsigned reviewer statement bound to the candidate: it proves what was
// reviewed, not who reviewed it. A legacy `signature` field is ignored.
import { z } from 'zod';

const nonempty = z.string().trim().min(1);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const bindingSchema = z.object({
  task: nonempty, candidate: z.string().regex(/^[a-f0-9]{40}$/), policyDigest: digest,
  criteria: z.array(nonempty).min(1), builderId: nonempty,
}).strict();
const contextSchema = bindingSchema.extend({
  runId: nonempty, evidenceDigest: digest, runStartedAt: z.iso.datetime(),
});
const statementSchema = contextSchema.extend({
  schema: z.literal(1),
  reviewer: z.object({ id: nonempty, sessionId: nonempty, freshContext: z.literal(true), readOnly: z.literal(true) }).strict(),
  issuedAt: z.iso.datetime(), counterexample: nonempty, unresolvedRisks: z.array(nonempty),
  results: z.array(z.object({ id: nonempty, status: z.enum(['MET', 'NOT_MET', 'UNPROVEN']), evidence: z.array(nonempty).min(1), finding: nonempty }).strict()).min(1),
});
const envelopeSchema = z.object({ statement: statementSchema });
export type GradeContext = z.infer<typeof contextSchema>;
export type GradeBinding = z.infer<typeof bindingSchema>;
export type GradeTrust = { reviewerId: string };
export type GradeResult = { ok: boolean; errors: string[] };

// Sorted JSON keys; arrays retain order. Used for stable digests.
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new Error('non-JSON grade value');
  return encoded;
};
export const gradeBytes = (statement: unknown): Buffer => Buffer.from(canonical(statement), 'utf8');
const sameSet = (a: readonly string[], b: readonly string[]) => a.length > 0 && a.length === b.length && new Set(a).size === a.length && new Set(b).size === b.length && a.every((id) => b.includes(id));

export const authenticateGrade = (envelope: unknown, expected: GradeBinding, trust: GradeTrust): GradeResult => {
  const parsed = envelopeSchema.safeParse(envelope);
  const binding = bindingSchema.safeParse(expected);
  if (!parsed.success || !binding.success) return { ok: false, errors: ['UNPROVEN: missing or malformed grade/binding'] };
  const { statement: s } = parsed.data;
  const errors: string[] = [];
  if (!trust.reviewerId || s.reviewer.id !== trust.reviewerId) errors.push('untrusted reviewer');
  if (s.reviewer.id === s.builderId) errors.push('self-grading is forbidden');
  for (const field of ['task', 'candidate', 'policyDigest', 'builderId'] as const) {
    if (s[field] !== expected[field]) errors.push(`grade ${field} mismatch`);
  }
  if (!sameSet(s.criteria, expected.criteria) || !sameSet(s.results.map((r) => r.id), expected.criteria)) errors.push('missing, duplicate or unknown criterion');
  if (s.results.some((r) => r.status !== 'MET')) errors.push('not every criterion is MET');
  if (s.unresolvedRisks.length) errors.push('unresolved review risks');
  if (Date.parse(s.issuedAt) < Date.parse(s.runStartedAt)) errors.push('grade predates verification run');
  return { ok: errors.length === 0, errors };
};

export const verifyGrade = (envelope: unknown, expected: GradeContext, trust: GradeTrust): GradeResult => {
  const context = contextSchema.safeParse(expected);
  if (!context.success) return { ok: false, errors: ['UNPROVEN: malformed verification context'] };
  const { runId: _run, evidenceDigest: _digest, runStartedAt: _started, ...binding } = expected;
  const result = authenticateGrade(envelope, binding, trust);
  if (!result.ok) return result;
  const { statement } = envelopeSchema.parse(envelope);
  const errors = ['runId', 'evidenceDigest', 'runStartedAt'].filter((field) => statement[field as keyof GradeContext] !== expected[field as keyof GradeContext]).map((field) => `grade ${field} mismatch`);
  return { ok: errors.length === 0, errors };
};
