import { z } from 'zod';
import { normalize } from 'node:path';
import type { Journey } from './journeys';
import { explainComplete, explainExpected } from './explain-proof';
import { retrievalComplete, retrievalInputs } from './retrieval-proof';
import { teachComplete, teachInput } from './teach-proof';
import { longPageComplete, longPageInputs } from './long-page-proof';
import { understandComplete, understandInputs } from './understand-proof';

type Recipe = { id: string; cases: string[]; steps: string[]; caseSteps: Record<string, string[]> };
const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && new Set(a).size === a.length && a.every(x => b.includes(x));

const mismatched = (recipe: Recipe, row: Journey) => {
  const labels = recipe.caseSteps?.[row.title];
  return !labels || !sameSet(labels, row.steps.map(s => s.name));
};

type ReadScreenshot = (path: string) => Buffer | undefined;
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

const screenshotGaps = (cases: Journey[], readArtifact: ReadScreenshot): string[] => {
  const seen = new Set<string>();
  return cases.flatMap(row => row.steps).flatMap(({ path }) => {
    const key = normalize(path);
    if (seen.has(key)) return ['duplicate screenshot ' + path];
    seen.add(key);
    const bytes = readArtifact(path);
    if (!bytes) return ['missing screenshot ' + path];
    return bytes.subarray(0, PNG.length).equals(PNG) ? [] : ['invalid PNG screenshot ' + path];
  });
};

const recipeGaps = (recipe: Recipe, cases: Journey[]): string[] => {
  const labels = cases.flatMap(row => row.steps.map(step => step.name));
  return [
    ...cases.filter(row => mismatched(recipe, row)).map(row => row.title + ' step mismatch'),
    ...(recipe.cases.length && sameSet(recipe.steps, labels) ? [] : [recipe.id + ' step mismatch']),
  ];
};

const duplicatePaths = (label: string, paths: readonly (string | undefined)[]): string[] => {
  const seen = new Set<string>();
  return paths.flatMap((path) => {
    if (!path) return [];
    const key = normalize(path);
    if (seen.has(key)) return [`duplicate ${label} ${path}`];
    seen.add(key);
    return [];
  });
};

export const caseGaps = (recipes: Recipe[], results: Journey[], readArtifact: ReadScreenshot): string[] => {
  const titles = recipes.flatMap(r => r.cases);
  return [
    ...(sameSet(titles, results.map(r => r.title)) ? [] : ['Playwright cases differ from the feature map']),
    ...recipes.flatMap(recipe => recipeGaps(recipe, results.filter(row => recipe.cases.includes(row.title)))),
    ...screenshotGaps(results, readArtifact),
    ...duplicatePaths('end screenshot', results.map(r => r.end)),
    ...duplicatePaths('video', results.map(r => r.video)),
    ...duplicatePaths('trace', results.map(r => r.trace)),
  ];
};

export const OFFLINE = {
  grading: ['--set', 'synthetic', '--mode', 'replay'],
  practice: ['--mode', 'replay', '--from', 'qa/evals/practice/live-20261212-07c7159-deepseek-low.replies.json'],
  reading: ['--mode', 'scripted'],
  worksheets: ['--mode', 'replay'],
  retrieval: [],
  teach: ['--mode', 'replay'],
  explain: ['--mode', 'replay'],
  understand: ['--mode', 'replay'],
  'long-page': ['--mode', 'replay'],
};
export type Suite = keyof typeof OFFLINE;

export const replayInputs = {
  grading: 'qa/evals/baselines/grading-synthetic-replies.json',
  practice: OFFLINE.practice[3],
  worksheets: 'qa/evals/worksheet/replies.json',
  teach: teachInput,
};
/** The committed files a suite's report is checked against: its recorded replies, for retrieval also the cases. Reading is scripted. */
export const expectedOf = (suite: Suite, read: (path: string) => string | undefined): unknown => {
  const json = (path: string): unknown => JSON.parse(read(path) ?? 'null');
  if (suite === 'retrieval') return { cases: json(retrievalInputs.cases), replies: json(retrievalInputs.replies) };
  if (suite === 'explain') return explainExpected(read);
  if (suite === 'understand') return json(understandInputs.cases);
  if (suite === 'long-page') return json(longPageInputs.cases);
  const input = (replayInputs as Partial<Record<Suite, string>>)[suite];
  return input ? json(input) : undefined;
};
const text = z.string().min(1);
const record = z.object({
  id: text.optional(), case: text.optional(), repeat: z.number().int().optional(),
  kind: text.optional(), model: text, effort: text,
});
type Replay = Exclude<Suite, 'reading' | 'retrieval' | 'teach' | 'explain' | 'understand' | 'long-page'>;
// Scripted suites report pass or fail; there is nothing recorded to compare with.
const scriptedPass = z.object({ mode: z.literal('scripted'), passed: z.literal(true) });

const identity = (suite: Replay, r: z.infer<typeof record>) => JSON.stringify([
  r.model, r.effort, r.case ?? r.id, suite === 'grading' ? r.repeat : r.kind,
]);

const replayComplete = (suite: Replay, expected: unknown, runs: unknown) => {
  const input = z.array(record).min(1).safeParse(expected);
  const row = record.extend({
    error: z.never().optional(), ok: z.literal(true).optional(),
    ...(suite === 'grading' ? { case: text, repeat: z.number().int(), ok: z.literal(true), items: z.array(z.object({})).min(1) }
      : { id: text, findings: z.array(z.object({ check: text })) }),
  });
  const output = z.array(row).min(1).safeParse(runs);
  return input.success && output.success && sameSet(input.data.map(r => identity(suite, r)), output.data.map(r => identity(suite, r)));
};

const clean = z.array(z.unknown()).length(0);
const script = z.object({
  mode: z.literal('scripted'), passed: z.literal(true),
  failures: z.object({ reading: clean, grade: clean, math: clean, worksheet: clean }).strict(),
  // T107 C: visual retention is scored apart from model grading and explanation quality.
  figure: z.object({ figureGrading: clean, figureSameStem: clean, figureOldRecording: clean, figureReading: clean, figureTextMerged: clean }).strict(),
});
const shapeOf = (suite: Suite) => {
  if (suite === 'reading') return script.shape;
  if (suite === 'retrieval') return { ...scriptedPass.shape, results: z.unknown() };
  if (suite === 'explain') return { mode: z.literal('replay'), cases: z.unknown() };
  if (suite === 'understand') return { mode: z.literal('replay'), photo: z.unknown(), cases: z.unknown(), problems: z.unknown() };
  if (suite === 'long-page') return { mode: z.literal('replay'), pages: z.unknown(), problems: z.unknown() };
  return { mode: z.literal('replay'), ...(suite === 'teach' ? { talks: z.unknown(), reader: z.unknown() } : { runs: z.unknown() }) };
};
export const evalGaps = (suite: Suite, sha: string, value: unknown, expected?: unknown) => {
  const header = z.object({
    suite: z.literal(suite), sha: z.literal(sha), spentCny: z.literal(0), dirty: z.literal(false),
    ...shapeOf(suite),
    ...(['grading', 'practice'].includes(suite) ? { set: z.literal('synthetic') } : {}),
  }).safeParse(value);
  const complete = () => {
    if (suite === 'reading') return true;
    if (suite === 'teach') return teachComplete(expected, header.data);
    if (suite === 'understand') return understandComplete(expected, header.data);
    if (suite === 'long-page') return longPageComplete(expected, header.data);
    const data = header.data as { runs?: unknown; results?: unknown; cases?: unknown };
    if (suite === 'explain') return explainComplete(expected, data.cases);
    return suite === 'retrieval' ? retrievalComplete(expected, data.results) : replayComplete(suite, expected, data.runs);
  };
  const valid = header.success && complete();
  return valid ? [] : [suite + ': missing, stale, failed or incomplete offline evaluation'];
};
