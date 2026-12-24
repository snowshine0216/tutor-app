import { describe, expect, it } from 'vitest';
import { runAutoMatrix, runManualMatrix } from './matrix-harness';

describe('automatic switch interrupt matrix', () => {
  it('recovers every interrupt, health and extra-failure combination without losing healthy notes', { meta: { guards: ['R289.1'] }, timeout: 20_000 }, async () => {
    await expect(runAutoMatrix()).resolves.toBeUndefined();
  });
});

describe('manual rollback interrupt matrix', () => {
  it('recovers every manual rollback interrupt for a healthy or unhealthy previous release', { meta: { guards: ['R289.2'] }, timeout: 20_000 }, async () => {
    await expect(runManualMatrix()).resolves.toBeUndefined();
  });
});
