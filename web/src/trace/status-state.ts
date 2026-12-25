// Pure state controller for Phoenix export status: prevents stale pre-clear status from reporting 已清除.
import type { TraceStatus } from '../api';

export type StatusSnapshot = { status: TraceStatus | null; confirmed: boolean };

export const createStatusController = (
  fetcher: () => Promise<TraceStatus>,
  onChange: (snap: StatusSnapshot) => void,
) => {
  let gen = 0;
  let alive = true;
  let snap: StatusSnapshot = { status: null, confirmed: true };
  const emit = (next: StatusSnapshot) => { snap = next; if (alive) onChange(next); };
  const refresh = async (): Promise<TraceStatus | null> => {
    const mine = gen;
    try {
      const next = await fetcher();
      if (alive && mine === gen) emit({ status: next, confirmed: true });
      return next;
    } catch { return null; }
  };
  const beginClear = () => { gen += 1; emit({ status: snap.status, confirmed: false }); };
  const dispose = () => { alive = false; gen += 1; };
  return { refresh, beginClear, dispose, get: () => snap };
};
