import { describe, expect, it } from 'vitest';
import { assertScratchDataDir, requireSpend } from './safety';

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
  it('refuses backend/data and anything outside the scratch roots', () => {
    expect(() => assertScratchDataDir('/Users/me/Documents/Repository/tutor-app/backend/data', roots)).toThrow(/scratch/);
    expect(() => assertScratchDataDir('/repo/qa/runs/../../backend/data', roots)).toThrow(/scratch/);
    expect(() => assertScratchDataDir('/var/folders/xy/Tother', roots)).toThrow(/scratch/);
  });
});
