// Free: the replies a live note-pick run recorded, through today's parser and fallback (F08). A recorded call is
// found by its case and what was asked, so a changed question or note shows as not recorded, never as a stale pass.
import { DEFAULT_BRAIN } from '../../../backend/src/brain/defaults';
import { DEFAULT_SETTINGS } from '../../../backend/src/settings/schema';
import { replayProvider } from './replies';
import { askAll, questionsOf, type Loaded, type PickRecord, type Question } from './retrieval-jobs';
import { resultsOf } from './retrieval-score';

const FX = DEFAULT_SETTINGS.fxRate;

export const replayPicks = async (sets: readonly Loaded[], records: readonly PickRecord[]) => {
  const questions = [...new Set(records.map((r) => r.repeat))].flatMap((repeat) => {
    const recorded = sets.filter((from) => records.some((r) => r.set === from.name && r.repeat === repeat));
    return questionsOf(recorded, 1).map((q) => ({ ...q, repeat }));
  });
  const providerFor = (key: string, { from, repeat, asked }: Question) => {
    const found = records.find((r) => r.key === key && r.set === from.name && r.repeat === repeat && r.case === asked.id);
    return found && replayProvider({ ...found, case: String(found.case) });
  };
  const run = await askAll(questions, { effort: DEFAULT_BRAIN.practice.effort, now: () => new Date(), fx: FX, providerFor });
  return resultsOf(questions, run.done, FX);
};
