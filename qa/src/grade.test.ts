import { describe, expect, it } from 'vitest';
import { authenticateGrade, verifyGrade, type GradeContext } from './grade';

const REVIEWER = 'self-declared-reviewer';
const context: GradeContext = {
  task: 'T999', candidate: 'a'.repeat(40), runId: '20261217-run', evidenceDigest: 'b'.repeat(64),
  policyDigest: 'c'.repeat(64), criteria: ['C1', 'C2'], builderId: 'builder', runStartedAt: '2026-12-17T00:00:00.000Z',
};
const statement = () => ({
  schema: 1, ...context, reviewer: { id: REVIEWER, sessionId: 'fresh-review-session', freshContext: true, readOnly: true },
  issuedAt: '2026-12-17T01:00:00.000Z', counterexample: 'Attempted stale evidence substitution; rejected.', unresolvedRisks: [],
  results: context.criteria.map((id) => ({ id, status: 'MET', evidence: ['tests.json'], finding: 'Executed proof inspected.' })),
});
const signed = (s: unknown = statement()) => ({ statement: s });

describe('independent unsigned reviewer statement', () => {
  it('accepts an unsigned reviewer statement bound to the candidate', { meta: { guards: ['R175.1'] } }, () => {
    expect(verifyGrade({ statement: statement() }, context)).toEqual({ ok: true, errors: [] });
  });
  it('ignores an extra signature field on historical verdicts', { meta: { guards: ['R175.2'] } }, () => {
    expect(verifyGrade({ statement: statement(), signature: 'historic' }, context).ok).toBe(true);
  });
  it('accepts hosted authentication without local evidence', () => {
    expect(verifyGrade(signed(), context)).toEqual({ ok: true, errors: [] });
    const { runId: _run, evidenceDigest: _digest, runStartedAt: _time, ...hosted } = context;
    expect(authenticateGrade(signed(), hosted).ok).toBe(true);
  });
  it.each(['candidate', 'policyDigest', 'evidenceDigest', 'runId', 'task', 'builderId'] as const)('rejects mismatched %s', (field) => {
    expect(verifyGrade(signed(), { ...context, [field]: 'wrong' }).ok).toBe(false);
  });
  it('rejects a statement edited to another evidence digest', () => {
    expect(verifyGrade({ statement: { ...statement(), evidenceDigest: 'd'.repeat(64) } }, context).ok).toBe(false);
  });
  it('accepts a verdict without a configured reviewer id when the reviewer differs from the builder', { meta: { guards: ['R181.1'] } }, () => {
    expect(verifyGrade(signed(), context)).toEqual({ ok: true, errors: [] });
  });
  it('rejects a reviewer equal to the builder or without an id', { meta: { guards: ['R181.2'] } }, () => {
    const reviewer = (id: string) => ({ id, sessionId: 'x', freshContext: true, readOnly: true });
    expect(verifyGrade(signed({ ...statement(), reviewer: reviewer(context.builderId) }), context).errors).toContain('self-grading is forbidden');
    expect(verifyGrade(signed({ ...statement(), reviewer: reviewer('') }), context).ok).toBe(false);
  });
  it.each([
    { reviewer: { id: 'builder', sessionId: 'x', freshContext: true, readOnly: true } },
    { reviewer: { id: REVIEWER, sessionId: 'x', freshContext: false, readOnly: true } },
    { reviewer: { id: REVIEWER, sessionId: 'x', freshContext: true, readOnly: false } },
    { results: statement().results.slice(1) },
    { results: [...statement().results, statement().results[0]] },
    { results: [{ ...statement().results[0], id: 'UNKNOWN' }, statement().results[1]] },
    { results: [{ ...statement().results[0], status: 'UNPROVEN' }, statement().results[1]] },
    { results: [{ ...statement().results[0], evidence: [] }, statement().results[1]] },
    { counterexample: '' }, { unresolvedRisks: ['unresolved defect'] }, { issuedAt: '2026-12-16T00:00:00Z' },
  ])('rejects incomplete or non-independent grades: %j', (change) => {
    expect(verifyGrade(signed({ ...statement(), ...change }), context).ok).toBe(false);
  });
  it.each([undefined, {}, { statement: {} }])('fails closed for malformed or missing envelope %j', (value) => {
    expect(verifyGrade(value, context).ok).toBe(false);
  });
  it('requires independent expected criteria', () => {
    expect(verifyGrade(signed(), { ...context, criteria: [] }).ok).toBe(false);
    expect(verifyGrade(signed(), { ...context, criteria: ['C1', 'C1'] }).ok).toBe(false);
  });
});
