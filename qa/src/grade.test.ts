import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { authenticateGrade, gradeBytes, verifyGrade, type GradeContext } from './grade';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const trusted = { reviewerId: 'trusted-reviewer', publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() };
const context: GradeContext = {
  task: 'T999', candidate: 'a'.repeat(40), runId: '20261217-run', evidenceDigest: 'b'.repeat(64),
  policyDigest: 'c'.repeat(64), criteria: ['C1', 'C2'], builderId: 'builder', runStartedAt: '2026-12-17T00:00:00.000Z',
};
const statement = () => ({
  schema: 1, ...context, reviewer: { id: trusted.reviewerId, sessionId: 'fresh-review-session', freshContext: true, readOnly: true },
  issuedAt: '2026-12-17T01:00:00.000Z', counterexample: 'Attempted stale evidence substitution; rejected.', unresolvedRisks: [],
  results: context.criteria.map((id) => ({ id, status: 'MET', evidence: ['tests.json'], finding: 'Executed proof inspected.' })),
});
const signed = (s: unknown = statement()) => ({ statement: s, signature: sign(null, gradeBytes(s), privateKey).toString('base64') });

describe('independent signed readiness grade', () => {
  it('accepts an external signed control and hosted authentication without local evidence', () => {
    expect(verifyGrade(signed(), context, trusted)).toEqual({ ok: true, errors: [] });
    const { runId: _run, evidenceDigest: _digest, runStartedAt: _time, ...hosted } = context;
    expect(authenticateGrade(signed(), hosted, trusted).ok).toBe(true);
  });
  it.each(['candidate', 'policyDigest', 'evidenceDigest', 'runId', 'task', 'builderId'] as const)('rejects mismatched %s', (field) => {
    expect(verifyGrade(signed(), { ...context, [field]: 'wrong' }, trusted).ok).toBe(false);
  });
  it('rejects artifact tampering without re-signing', () => {
    const envelope = signed();
    envelope.statement = { ...statement(), evidenceDigest: 'd'.repeat(64) };
    expect(verifyGrade(envelope, context, trusted).ok).toBe(false);
  });
  it('rejects a signature from a branch-controlled disposable key', () => {
    const foreign = generateKeyPairSync('ed25519');
    const envelope = { statement: statement(), signature: sign(null, gradeBytes(statement()), foreign.privateKey).toString('base64') };
    expect(verifyGrade(envelope, context, trusted).ok).toBe(false);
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
  it.each([undefined, {}, { statement: {}, signature: 'bad' }])('fails closed for malformed or missing envelope %j', (value) => {
    expect(verifyGrade(value, context, trusted).ok).toBe(false);
  });
  it('requires external reviewer configuration and independent expected criteria', () => {
    expect(verifyGrade(signed(), context, { ...trusted, publicKeyPem: '' }).ok).toBe(false);
    expect(verifyGrade(signed(), { ...context, criteria: [] }, trusted).ok).toBe(false);
    expect(verifyGrade(signed(), { ...context, criteria: ['C1', 'C1'] }, trusted).ok).toBe(false);
  });
});
