import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { receiptProblems } from './check-receipt';
import { readArtifacts, readReceipt, writeReceipt } from './check-run-files';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const runDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-run-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'e2e'));
  writeFileSync(join(dir, 'report.json'), '{}');
  writeFileSync(join(dir, 'tests.json'), '[]');
  writeFileSync(join(dir, 'corrections.json'), '{}');
  writeFileSync(join(dir, 'checks.json'), '[]');
  return dir;
};

describe('writeReceipt', () => {
  it('writes a receipt that verifies, and notices a later swap of tests.json', () => {
    const dir = runDir();
    writeReceipt(dir, { sha: 'a'.repeat(40), dirty: false, startedAt: 't' });
    const id = { runId: dir.split('/').at(-1)!, sha: 'a'.repeat(40), dirty: false, startedAt: 't' };
    expect(receiptProblems(readReceipt(dir), id, id.sha, readArtifacts(dir))).toEqual([]);
    writeFileSync(join(dir, 'tests.json'), '[{"name":"old"}]');
    expect(receiptProblems(readReceipt(dir), id, id.sha, readArtifacts(dir))).toEqual(['tests.json does not match its receipt hash']);
  });

  it('covers e2e/e2e.json when the run has one', () => {
    const dir = runDir();
    writeFileSync(join(dir, 'e2e', 'e2e.json'), '[]');
    writeReceipt(dir, { sha: 'b', dirty: false, startedAt: 't' });
    expect(Object.keys(readReceipt(dir)!.files)).toContain('e2e/e2e.json');
  });
});
