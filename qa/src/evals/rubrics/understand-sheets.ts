// Understand-card sheets from a recorded 帮我读懂 run.
import type { Used } from './batch';
import type { Example } from './examples';
import { understandExamples, type UnderstandRubric } from './understand-examples';
import { replayUnderstandSync } from './understand-sync';

const keyOf = (row: { from: string; source: string }) => `${row.from}|${row.source}`;

export const chooseUnderstand = (
  path: string, rubric: UnderstandRubric, count: number, used: readonly Used[],
): { chosen: Example[]; short: boolean } => {
  const { file, talks } = replayUnderstandSync(path);
  const taken = new Set(used.map(keyOf));
  const pool = understandExamples(rubric, talks, file).filter((row) => !taken.has(keyOf(row)));
  if (!pool.length) throw new Error(`the understand recording has no examples for ${rubric}`);
  return { chosen: pool.slice(0, count), short: pool.length < count };
};
