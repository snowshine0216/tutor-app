// Free: the replies a live note-pick run recorded, through today's parser and fallback (F08). A recorded call is
// found by what was asked, so a changed question or note title shows as not recorded, never as a stale pass.
import { DEFAULT_BRAIN } from '../../../backend/src/brain/defaults';
import { DEFAULT_SETTINGS } from '../../../backend/src/settings/schema';
import { replayProvider } from './replies';
import { batchesOf, runBatches, type Batch, type Loaded, type PickRecord } from './retrieval-jobs';
import { resultsOf } from './retrieval-score';

const FX = DEFAULT_SETTINGS.fxRate;

// The recorded batches of one repeat, then every case they leave out, grouped as a live run would.
const planned = (from: Loaded, repeat: number, records: readonly PickRecord[]): Batch[] => {
  const recorded = records
    .map((r) => ({ from, repeat, cases: from.set.cases.filter((c) => r.cases.includes(c.id)) }))
    .filter((b) => b.cases.length);
  const covered = new Set(recorded.flatMap((b) => b.cases.map((c) => c.id)));
  const rest = { ...from, set: { ...from.set, cases: from.set.cases.filter((c) => !covered.has(c.id)) } };
  return [...recorded, ...batchesOf([rest], 1, 1).map((b) => ({ ...b, from, repeat }))];
};

export const replayPicks = async (sets: readonly Loaded[], records: readonly PickRecord[]) => {
  const batches = [...new Set(records.map((r) => r.repeat))].flatMap((repeat) => sets.flatMap((from) => {
    const mine = records.filter((r) => r.set === from.name && r.repeat === repeat);
    return mine.length ? planned(from, repeat, mine) : [];
  }));
  const providerFor = (key: string, { from, repeat }: Batch) => {
    const found = records.find((r) => r.key === key && r.set === from.name && r.repeat === repeat);
    return found && replayProvider({ ...found, case: found.cases.join(',') });
  };
  const run = await runBatches(batches, { effort: DEFAULT_BRAIN.practice.effort, now: () => new Date(), fx: FX, providerFor });
  return resultsOf(batches, run.done, FX);
};
