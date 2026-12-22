import { describe, expect, it } from 'vitest';
import { buildReceipt, receiptProblems, sha256Hex, type Artifacts, type RunIdentity } from './check-receipt';

const SHA = '26287e628a8b9004fee9a9e349a641de2903cd45';
const ID: RunIdentity = { runId: '20261220-101500-26287e6', sha: SHA, dirty: false, startedAt: '2026-12-20T10:15:00.000Z' };
const arts = (): Artifacts => ({
  'report.json': '{"ok":true}', 'tests.json': '[{"name":"new"}]', 'corrections.json': '{"rows":1}', 'checks.json': '[]', 'e2e/e2e.json': null,
});

describe('run receipt', () => {
  it('hashes the present artifacts and accepts an untouched run', () => {
    const receipt = buildReceipt(ID, arts());
    expect(receipt.files['report.json']).toBe(sha256Hex('{"ok":true}'));
    expect(Object.keys(receipt.files)).toEqual(['report.json', 'tests.json', 'corrections.json', 'checks.json']);
    expect(receiptProblems(receipt, ID, SHA, arts())).toEqual([]);
  });

  it('rejects an older run tests.json swapped in under the current report', { meta: { guards: ['R159.1'] } }, () => {
    const receipt = buildReceipt(ID, arts());
    const swapped = { ...arts(), 'tests.json': '[{"name":"old, since removed"}]' };
    expect(receiptProblems(receipt, ID, SHA, swapped)).toEqual(['tests.json does not match its receipt hash']);
  });

  it('reports a missing receipt', () => {
    expect(receiptProblems(null, ID, SHA, arts())[0]).toMatch(/receipt\.json is missing/);
  });

  it('rejects a receipt for another commit, run id, dirty flag or start time', () => {
    const other = buildReceipt({ ...ID, sha: 'f'.repeat(40), runId: 'other', dirty: true, startedAt: 'x' }, arts());
    const text = receiptProblems(other, ID, SHA, arts()).join('\n');
    expect(text).toMatch(/receipt sha .* is not the candidate/);
    expect(text).toMatch(/receipt runId "other"/);
    expect(text).toMatch(/receipt dirty true/);
    expect(text).toMatch(/receipt startedAt "x"/);
  });

  it('rejects a candidate that differs from the receipt sha even when the run matches the receipt', () => {
    expect(receiptProblems(buildReceipt(ID, arts()), ID, 'a'.repeat(40), arts())[0]).toMatch(/is not the candidate/);
  });

  it('rejects an uncovered, added or vanished artifact', () => {
    const receipt = buildReceipt(ID, arts());
    expect(receiptProblems(receipt, ID, SHA, { ...arts(), 'e2e/e2e.json': '[]' })).toEqual(['e2e/e2e.json is not covered by the receipt']);
    const withE2e = buildReceipt(ID, { ...arts(), 'e2e/e2e.json': '[]' });
    expect(receiptProblems(withE2e, ID, SHA, arts())).toEqual(['receipt lists e2e/e2e.json but the file is missing']);
    const thin = { ...receipt, files: { 'report.json': receipt.files['report.json']! } };
    expect(receiptProblems(thin, ID, SHA, arts()).join('\n')).toMatch(/receipt does not cover tests\.json/);
  });

  it('rejects an unknown receipt schema', () => {
    expect(receiptProblems({ ...buildReceipt(ID, arts()), schema: 'x' }, ID, SHA, arts())[0]).toMatch(/schema x/);
  });
});
