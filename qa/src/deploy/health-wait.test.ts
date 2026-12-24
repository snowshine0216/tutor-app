import { describe, expect, it } from 'vitest';
import { HEALTH_AFTER_START_MS, HEALTH_REQUEST_MS, IDLE_HEALTH_MS } from '../../../deploy/src/health';
import { fetchHealth } from '../../../deploy/src/health';

describe('health timeouts', () => {
  it('allows 60 seconds after a start and 2 seconds per request', () => {
    expect(HEALTH_AFTER_START_MS).toBe(60_000);
    expect(HEALTH_REQUEST_MS).toBe(2_000);
  });

  it('keeps the every-minute idle check quick', () => {
    expect(IDLE_HEALTH_MS).toBeLessThanOrEqual(5_000);
    expect(IDLE_HEALTH_MS).toBeGreaterThan(0);
  });

  it('aborts a health request that exceeds the per-request timeout', async () => {
    const started = Date.now();
    const ok = await fetchHealth(9, 50, async () => new Promise(() => undefined));
    expect(ok).toBe(false);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
