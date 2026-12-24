import { describe, expect, it } from 'vitest';
import { waitUntil } from '../../../deploy/src/health';

describe('health wait', () => {
  it('returns true as soon as the check succeeds', async () => {
    const seen = { n: 0 };
    const ok = async () => { seen.n += 1; return seen.n >= 2; };
    expect(await waitUntil(ok, 5, async () => undefined)).toBe(true);
    expect(seen.n).toBe(2);
  });
  it('returns false after the last try fails', async () => {
    expect(await waitUntil(async () => false, 3, async () => undefined)).toBe(false);
  });
});
