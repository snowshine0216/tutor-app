// Teaching-card sheets: replay the recording, pick rows, and report a short supply.
import type { Used } from './batch';
import type { Example } from './examples';
import { talkExamples, type TalkRubric } from './talk-examples';
import { replayTalksSync } from './talk-sync';

const keyOf = (row: { from: string; source: string }) => `${row.from}|${row.source}`;

export const chooseTalks = (
  teachDir: string, rubric: TalkRubric, count: number, used: readonly Used[],
): { chosen: Example[]; short: boolean } => {
  const { file, talks } = replayTalksSync(teachDir);
  const taken = new Set(used.map(keyOf));
  const pool = talkExamples(rubric, talks, file, talks.length * 4).filter((row) => !taken.has(keyOf(row)));
  if (!pool.length) throw new Error(`the teaching recording has no examples for ${rubric}`);
  return { chosen: pool.slice(0, count), short: pool.length < count };
};

export const talkWrote = (n: number, paths: readonly string[], short: boolean) =>
  `wrote ${n} examples for each reader${short ? ' (the recording has no more)' : ''}:\n${paths.join('\n')}`;
