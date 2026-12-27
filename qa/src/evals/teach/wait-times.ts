// Waits measured by the live provider. A retried plan's wait includes both calls.
import type { RecordedCall } from '../replies';
import type { TeachRecordedTalk } from './runner';

const callTimes = (calls: readonly RecordedCall[]): number[] =>
  calls.flatMap((call) => 'latencyMs' in call ? [call.latencyMs] : []);

const combinedTime = (calls: readonly RecordedCall[]): number[] => {
  const times = callTimes(calls);
  return times.length && times.length === calls.length ? [times.reduce((a, b) => a + b, 0)] : [];
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(3)} s`;

const waitLine = (label: string, waits: number[]): string => {
  if (!waits.length) return `  ${label}: no timings`;
  const sorted = waits.toSorted((a, b) => a - b);
  const median = (sorted[Math.floor((waits.length - 1) / 2)]! + sorted[Math.floor(waits.length / 2)]!) / 2;
  return `  ${label} (${waits.length}): median ${seconds(median)}, slowest ${seconds(sorted.at(-1)!)}`;
};

export const formatRecordedWaits = (recording: readonly TeachRecordedTalk[]): string[] => {
  // The CLI saves the same cached pick and plan with both sibling talks.
  const cases = [...new Map(recording.map((r) => [r.caseId, r])).values()];
  return [
    'Recorded model wait:',
    waitLine('note choice', cases.flatMap((r) => combinedTime(r.pickCalls))),
    waitLine('plan including any retry', cases.flatMap((r) => combinedTime(r.planCalls))),
    waitLine('plan with a retry', cases.filter((r) => r.planCalls.length > 1).flatMap((r) => combinedTime(r.planCalls))),
    waitLine('spoken line', recording.flatMap((r) => callTimes(r.speakCalls))),
    waitLine('reply reader', recording.flatMap((r) => callTimes(r.readCalls ?? []))),
  ];
};
