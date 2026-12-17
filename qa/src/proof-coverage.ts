import { z } from 'zod';
import type { Journey } from './journeys';

type Recipe = { id: string; cases: string[]; steps: string[] };
const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && new Set(a).size === a.length && a.every(x => b.includes(x));

export const caseGaps = (recipes: Recipe[], results: Journey[], exists: (path: string) => boolean) => {
  const titles = recipes.flatMap(r => r.cases);
  const gaps = sameSet(titles, results.map(r => r.title)) ? [] : ['Playwright cases differ from the feature map'];
  for (const recipe of recipes) {
    const cases = results.filter(r => recipe.cases.includes(r.title));
    const steps = cases.flatMap(r => r.steps);
    if (!recipe.cases.length || !sameSet(recipe.steps, steps.map(s => s.name))) gaps.push(recipe.id + ' step mismatch');
    for (const step of steps) if (!exists(step.path)) gaps.push('missing screenshot ' + step.path);
  }
  return gaps;
};

export const OFFLINE = {
  grading: ['--set', 'synthetic', '--mode', 'replay'],
  practice: ['--mode', 'replay', '--from', 'qa/evals/practice/live-20261212-07c7159-deepseek-low.replies.json'],
  reading: ['--mode', 'scripted'],
  worksheets: ['--mode', 'replay'],
};
export type Suite = keyof typeof OFFLINE;

export const evalGaps = (suite: Suite, sha: string, value: unknown) => {
  const result = z.object({
    suite: z.literal(suite), sha: z.literal(sha), spentCny: z.literal(0), dirty: z.literal(false),
    ...(suite === 'reading' ? { mode: z.literal('scripted'), passed: z.literal(true) }
      : { mode: z.literal('replay'), runs: z.array(z.object({})).min(1) }),
    ...(['grading', 'practice'].includes(suite) ? { set: z.literal('synthetic') } : {}),
  }).safeParse(value);
  return result.success ? [] : [suite + ': missing, stale or invalid offline evaluation'];
};
