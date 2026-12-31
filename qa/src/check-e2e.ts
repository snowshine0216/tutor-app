// Pure: reconcile the raw Playwright report with the journeys the verify report claims. The receipt only hashes
// e2e/e2e.json, so its contents must be read with the producer's own parser (journeys.ts) and compared here.
import { journeysFrom } from './journeys';

type Row = { title: string; status: string };
type Result = { status?: unknown };
type Test = { projectName?: unknown; status?: unknown; results?: unknown };
type Spec = { title?: unknown; tests?: unknown };
type Suite = { specs?: unknown; suites?: unknown };

const list = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
const specsIn = (suite: Suite): Spec[] => [...list<Spec>(suite.specs), ...list<Suite>(suite.suites).flatMap(specsIn)];

// journeysFrom keeps one result per spec, so a failed project behind a passing one is invisible there. Walk every
// suite, spec, test (one per project) and result: the test must be expected and its final retry must have passed.
const testProblem = (title: string, t: Test): string | undefined => {
  const project = typeof t.projectName === 'string' && t.projectName ? t.projectName : '(default)';
  const results = list<Result>(t.results);
  const final = results.at(-1)?.status ?? 'missing';
  const bad = results.length === 0 || final !== 'passed' ? String(final) : t.status !== undefined && t.status !== 'expected' ? String(t.status) : undefined;
  return bad === undefined ? undefined : `e2e/e2e.json journey "${title}" project "${project}" is ${bad}`;
};

export const projectProblems = (json: unknown): string[] =>
  list<Suite>((json as { suites?: unknown } | null)?.suites).flatMap(specsIn)
    .flatMap((spec) => list<Test>(spec.tests).map((t) => testProblem(String(spec.title ?? ''), t)))
    .filter((p): p is string => p !== undefined);
const label = (rows: readonly Row[]) => rows.map((r) => `${r.title}=${r.status}`).join(', ') || 'none';

const duplicateTitles = (rows: readonly Row[]): string[] => {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.title, (counts.get(r.title) ?? 0) + 1);
  return [...counts].filter(([, n]) => n > 1).map(([title, n]) => `e2e/e2e.json duplicate journey "${title}" (${n} times)`);
};

export const e2eProblems = (text: string | null, reportJourneys: readonly Row[]): string[] => {
  let parsed: unknown = { suites: [] };
  if (text !== null) {
    try { parsed = JSON.parse(text); } catch { return ['e2e/e2e.json is not valid JSON']; }
    if (!Array.isArray((parsed as { suites?: unknown } | null)?.suites)) return ['e2e/e2e.json is not a Playwright report'];
  }
  const native = journeysFrom(parsed, '');
  const failed = [...native.filter((j) => j.status !== 'passed').map((j) => `e2e/e2e.json journey "${j.title}" is ${j.status}`), ...projectProblems(parsed)];
  const same = native.length === reportJourneys.length && native.every((j, i) => j.title === reportJourneys[i]?.title && j.status === reportJourneys[i]?.status);
  return [...failed, ...duplicateTitles(native), ...(same ? [] : [`e2e/e2e.json journeys do not match report.journeys (e2e: ${label(native)}; report: ${label(reportJourneys)})`])];
};
