import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REPORT_ONLY_MARKER, reportOnlyProblems } from './check-exception';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const adapter = (commands: Record<string, string>): string => JSON.stringify({ commands });
const WITH = `Commands. ${REPORT_ONLY_MARKER}, so it does not block.`;

describe('trust-loop report-only exception tripwire', () => {
  it('requires the exception in CLAUDE.md while fuzz is unmapped', () => {
    expect(reportOnlyProblems(adapter({ unit: 'test' }), WITH)).toEqual([]);
    expect(reportOnlyProblems(adapter({ unit: 'test' }), 'Commands.')).toEqual([
      'fuzz is unmapped — CLAUDE.md must state that the trust-loop gate is report-only',
    ]);
  });

  it('rejects the exception once fuzz is mapped', () => {
    expect(reportOnlyProblems(adapter({ fuzz: 'test:fuzz' }), 'Commands.')).toEqual([]);
    expect(reportOnlyProblems(adapter({ fuzz: 'test:fuzz' }), WITH)).toEqual([
      'fuzz is mapped — remove the report-only exception from CLAUDE.md so the trust-loop gate blocks',
    ]);
  });

  it('trust-loop gate stays report-only only while fuzz is unmapped', () => {
    const adapterText = readFileSync(resolve(ROOT, '.trust-loop/adapter.json'), 'utf8');
    const claudeText = readFileSync(resolve(ROOT, 'CLAUDE.md'), 'utf8');
    expect(reportOnlyProblems(adapterText, claudeText)).toEqual([]);
  });
});
