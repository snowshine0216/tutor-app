// The model replies a live eval run recorded, and a provider that plays them back (replay mode: free, no photo,
// no network). Replay re-runs our own parse and calculator code over real model output (docs/SPEC-qa.md Rule 4).
import type { BrainProvider, BrainProviderId, CompleteResult } from '../../../backend/src/brain/types';

export type RecordedCall = CompleteResult | { error: string };
export type Recorded = {
  case: string; provider: BrainProviderId; model: string; effort: string; repeat: number;
  /** Every call of the case in order, including the retry after an unreadable reply and a provider error. */
  calls: RecordedCall[];
};

const isError = (c: RecordedCall): c is { error: string } => 'error' in c;

/** A live provider that also keeps each reply (or error) it gave, in order. */
export const recording = (p: BrainProvider): { provider: BrainProvider; calls: RecordedCall[] } => {
  const calls: RecordedCall[] = []; // filled at the I/O edge, one entry per call
  const complete: BrainProvider['complete'] = async (req) => {
    try {
      const r = await p.complete(req);
      calls.push(r);
      return r;
    } catch (e) {
      calls.push({ error: (e as Error).message });
      throw e;
    }
  };
  return { provider: { ...p, complete }, calls };
};

export const replayProvider = (rec: Recorded): BrainProvider => {
  const next = { i: 0 }; // which recorded call comes next
  return {
    id: rec.provider, model: rec.model,
    complete: async () => {
      const c = rec.calls[next.i];
      next.i += 1;
      if (!c) throw new Error(`no recorded reply for call ${next.i} of ${rec.case} (${rec.model}/${rec.effort} #${rec.repeat})`);
      if (isError(c)) throw new Error(c.error);
      return c;
    },
  };
};
