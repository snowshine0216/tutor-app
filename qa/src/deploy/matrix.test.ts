import { describe, expect, it } from 'vitest';
import { runHealthyFallbackCase } from './matrix-harness';
import { runAutoMatrix, runManualMatrix } from './matrix-workers';
import './test-timeout';

describe('automatic switch interrupt matrix', () => {
  it('recovers every interrupt, health and extra-failure combination without losing healthy notes', { meta: { guards: ['R289.1', 'R292.4'] }, timeout: 60_000 }, async () => {
    await expect(runAutoMatrix()).resolves.toBeUndefined();
  });

  it('keeps a note served by the recovered old release while a restore is due', { meta: { guards: ['R292.11'] } }, async () => {
    await expect(runHealthyFallbackCase()).resolves.toBeUndefined();
  });
});

describe('manual rollback interrupt matrix', () => {
  it('recovers every manual rollback interrupt for a healthy or unhealthy previous release', { meta: { guards: ['R289.2'] }, timeout: 60_000 }, async () => {
    await expect(runManualMatrix()).resolves.toBeUndefined();
  });
});
