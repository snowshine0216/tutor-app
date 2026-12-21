import { describe, expect, it } from 'vitest';
import { authenticateGrade, verifyGrade, type GradeContext } from './grade';

const trusted = { reviewerId: 'trusted-reviewer' };
const context: GradeContext = {
  task: 'T999', candidate: 'a'.repeat(40), runId: '20261217-run', evidenceDigest: 'b'.repeat(64),
  policyDigest: 'c'.repeat(64), criteria: ['C1', 'C2'], builderId: 'builder', runStartedAt: '2026-12-17T00:00:00.000Z',
};
const statement = () => ({
  schema: 1, ...context, reviewer: { id: trusted.reviewerId, sessionId: 'fresh-review-session', freshContext: true, readOnly: true },
  issuedAt: '2026-12-17T01:00:00.000Z', counterexample: 'Attempted stale evidence substitution; rejected.', unresolvedRisks: [],
  results: context.criteria.map((id) => ({ id, status: 'MET', evidence: ['tests.json'], finding: 'Executed proof inspected.' })),
});
const signed = (s: unknown = statement()) => ({ statement: s });

describe('independent unsigned reviewer statement', () => {
  it('accepts an unsigned reviewer statement bound to the candidate', () => {
    expect(verifyGrade({ statement: statement() }, context, trusted)).toEqual({ ok: true, errors: [] });
  });
  it('ignores an extra signature field on historical verdicts', () => {
    expect(verifyGrade({ statement: statement(), signature: 'historic' }, context, trusted).ok).toBe(true);
  });
  it('accepts hosted authentication without local evidence', () => {
    expect(verifyGrade(signed(), context, trusted)).toEqual({ ok: true, errors: [] });
    const { runId: _run, evidenceDigest: _digest, runStartedAt: _time, ...hosted } = context;
    expect(authenticateGrade(signed(), hosted, trusted).ok).toBe(true);
  });
  it.each(['candidate', 'policyDigest', 'evidenceDigest', 'runId', 'task', 'builderId'] as const)('rejects mismatched %s', (field) => {
    expect(verifyGrade(signed(), { ...context, [field]: 'wrong' }, trusted).ok).toBe(false);
  });
  it('rejects a statement edited to another evidence digest', () => {
    expect(verifyGrade({ statement: { ...statement(), evidenceDigest: 'd'.repeat(64) } }, context, trusted).ok).toBe(false);
  });
  it('rejects a reviewer that is not the configured TUTOR_REVIEWER_ID', () => {
    expect(verifyGrade(signed(), context, { reviewerId: 'someone-else' }).ok).toBe(false);
    expect(verifyGrade(signed(), context, { reviewerId: '' }).ok).toBe(false);
  });
  it.each([
    { reviewer: { id: 'builder', sessionId: 'x', freshContext: true, readOnly: true } },
    { reviewer: { id: trusted.reviewerId, sessionId: 'x', freshContext: false, readOnly: true } },
    { reviewer: { id: trusted.reviewerId, sessionId: 'x', freshContext: true, readOnly: false } },
    { results: statement().results.slice(1) },
    { results: [...statement().results, statement().results[0]] },
    { results: [{ ...statement().results[0], id: 'UNKNOWN' }, statement().results[1]] },
    { results: [{ ...statement().results[0], status: 'UNPROVEN' }, statement().results[1]] },
    { results: [{ ...statement().results[0], evidence: [] }, statement().results[1]] },
    { counterexample: '' }, { unresolvedRisks: ['unresolved defect'] }, { issuedAt: '2026-12-16T00:00:00Z' },
  ])('rejects incomplete or non-independent grades: %j', (change) => {
    expect(verifyGrade(signed({ ...statement(), ...change }), context, trusted).ok).toBe(false);
  });
  it.each([undefined, {}, { statement: {} }])('fails closed for malformed or missing envelope %j', (value) => {
    expect(verifyGrade(value, context, trusted).ok).toBe(false);
  });
  it('requires independent expected criteria', () => {
    expect(verifyGrade(signed(), { ...context, criteria: [] }, trusted).ok).toBe(false);
    expect(verifyGrade(signed(), { ...context, criteria: ['C1', 'C1'] }, trusted).ok).toBe(false);
  });
});
