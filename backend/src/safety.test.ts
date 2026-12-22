import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIVE_DATA_DIR } from './config';
import { assertScratchDataDir, requireSpend } from './safety';
import { testConfig } from './test-config';

describe('requireSpend (QD3: gates automated spend only)', () => {
  it('passes with ALLOW_SPEND=1', () => {
    expect(() => requireSpend({ ALLOW_SPEND: '1' })).not.toThrow();
  });
  it('refuses without it, and LIVE=1 alone is not enough', () => {
    expect(() => requireSpend({})).toThrow(/ALLOW_SPEND=1/);
    expect(() => requireSpend({ LIVE: '1' })).toThrow(/ALLOW_SPEND=1/);
  });
  it('review #1: refuses ALLOW_SPEND that comes from .env (it must be set for one run, on the command line)', () => {
    expect(() => requireSpend({ ALLOW_SPEND: '1' }, 'QWEN_API_KEY=x\nALLOW_SPEND=1\n')).toThrow(/\.env/);
    expect(() => requireSpend({ ALLOW_SPEND: '1' }, 'QWEN_API_KEY=x\n# ALLOW_SPEND=1\n')).not.toThrow();
  });
});

describe('assertScratchDataDir (automated runs never write the live data)', () => {
  const roots = ['/var/folders/xy/T', '/repo/qa/runs'];
  it('accepts a dir inside a scratch root', () => {
    expect(() => assertScratchDataDir('/var/folders/xy/T/tutor-e2e-1', roots)).not.toThrow();
    expect(() => assertScratchDataDir('/repo/qa/runs/20261211-x/data', roots)).not.toThrow();
  });
  it('refuses backend/data and anything outside the scratch roots', { meta: { guards: ['R2.2'] } }, () => {
    expect(() => assertScratchDataDir('/Users/me/Documents/Repository/tutor-app/backend/data', roots)).toThrow(/scratch/);
    expect(() => assertScratchDataDir('/repo/qa/runs/../../backend/data', roots)).toThrow(/scratch/);
    expect(() => assertScratchDataDir('/var/folders/xy/Tother', roots)).toThrow(/scratch/);
  });
  it('T57 (C12-12): refuses the live data folder even when a scratch root lies inside it (TMPDIR pointed there)', () => {
    const live = '/repo/backend/data';
    expect(() => assertScratchDataDir(`${live}/tmp/tutor-test-1`, [`${live}/tmp`], live)).toThrow(/live data/);
    expect(() => assertScratchDataDir(live, [live, '/'], live)).toThrow(/live data/);
    expect(() => assertScratchDataDir('/var/folders/xy/T/tutor-test-1', roots, live)).not.toThrow();
  });
});

describe('T57 (C12-12): testConfig never makes its scratch folder inside the live data', () => {
  it('refuses a TMPDIR inside the live data folder, before creating anything there', { meta: { guards: ['R2.3'] } }, () => {
    const before = process.env.TMPDIR;
    const inLive = join(LIVE_DATA_DIR, 'tmp-never-created');
    process.env.TMPDIR = inLive;
    try {
      expect(() => testConfig()).toThrow(/live data/);
      expect(existsSync(inLive)).toBe(false);
    } finally {
      if (before === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = before;
    }
  });
  it('makes a scratch folder under the usual temp folder', () => {
    expect(testConfig().dataDir.startsWith(tmpdir())).toBe(true);
  });
});
