import { describe, it, expect } from 'vitest';
import type { TraceStatus } from '../api';
import { createStatusController, type StatusSnapshot } from './status-state';

const okStatus = (clearing: boolean): TraceStatus => ({ enabled: true, waiting: 0, skipped: 0, clearing, lastError: null });

const deferred = () => {
  let resolve!: (s: TraceStatus) => void;
  return { promise: new Promise<TraceStatus>((r) => { resolve = r; }), resolve };
};

describe('trace status controller', () => {
  it('never confirms a clear from a delayed or stale pre-clear status response', async () => {
    const stale = deferred();
    const fresh = deferred();
    const calls = [stale.promise, fresh.promise];
    let latest: StatusSnapshot = { status: okStatus(false), confirmed: true };
    const ctrl = createStatusController(() => calls.shift()!, (s) => { latest = s; });
    const p1 = ctrl.refresh();
    ctrl.beginClear();
    expect(latest.confirmed).toBe(false);
    const p2 = ctrl.refresh();
    stale.resolve(okStatus(false));
    await p1;
    expect(latest.confirmed).toBe(false);
    fresh.resolve(okStatus(true));
    await p2;
    expect(latest).toEqual({ status: okStatus(true), confirmed: true });
  });

  it('keeps confirmed=false when the post-clear status request fails, then confirms on retry', async () => {
    let fail = true;
    const fetcher = async () => { if (fail) throw new Error('down'); return okStatus(false); };
    let latest: StatusSnapshot = { status: okStatus(false), confirmed: true };
    const ctrl = createStatusController(fetcher, (s) => { latest = s; });
    ctrl.beginClear();
    expect(await ctrl.refresh()).toBeNull();
    expect(latest.confirmed).toBe(false);
    fail = false;
    await ctrl.refresh();
    expect(latest).toEqual({ status: okStatus(false), confirmed: true });
  });
});
