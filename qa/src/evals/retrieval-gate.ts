// Pure: what makes a replay of the committed made-up picks fail (F08). It checks that the recording still answers
// today's prompt and that each case got what its reply names. Time limits and wiring are for the app's own tests.
import { LONG_NOTE, type PickRecord } from './retrieval-jobs';
import type { Result } from './retrieval-score';

/** Case id, and LONG_NOTE, to the sha256 of the pick prompt. */
export type Prompts = Readonly<Record<string, string>>;
export const promptsOf = (records: readonly PickRecord[]): Prompts =>
  Object.fromEntries(records.flatMap((r) => (r.set === 'made-up' && r.prompt ? [[r.case, r.prompt]] : [])));

const casesOf = (made: readonly Result[], of: (r: Result) => readonly number[]) => [...new Set(made.flatMap(of))].join(', ');

const changed = (r: Result, recorded: Prompts) =>
  Object.entries(r.prompts).flatMap(([id, hash]) => (recorded[id] === hash ? [] : [Number(id)]));

export type Recording = { prompts: Prompts | undefined; path: string; required: boolean; longNote: string };

const promptFailures = (made: readonly Result[], { prompts, path, required, longNote }: Recording) => {
  if (!prompts) return required ? [`FAIL made-up: no prompt hashes in ${path}`] : [];
  const ids = casesOf(made, (r) => changed(r, prompts));
  const what = [...(ids ? [`cases ${ids}`] : []), ...(prompts[LONG_NOTE] === longNote ? [] : ['a long note'])];
  return what.map((of) => `FAIL made-up: the pick prompt of ${of} changed: record the picks again`);
};

export const failures = (made: readonly Result[], recording: Recording): string[] => {
  const differing = casesOf(made, (r) => r.differs);
  return [
    ...(made.length && made.every((r) => !r.gaps.length) ? [] : ['FAIL made-up: the recorded picks do not meet the bar']),
    // The keyword search meets the bar on the made-up cases by itself, so a pick that fell back to it must not pass.
    ...(made.some((r) => r.fellBack.length || r.unasked.length)
      ? ['FAIL made-up: a recorded pick was not used (the app fell back to the keyword search, or never asked)'] : []),
    ...(differing ? [`FAIL made-up: cases ${differing} did not get the notes of their recorded reply`] : []),
    ...promptFailures(made, recording),
  ];
};
