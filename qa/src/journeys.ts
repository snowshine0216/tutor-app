// Pure: the journeys of one verify run, read from Playwright's JSON report, so the run's report can link each journey's
// step screenshots, video and trace (paths relative to the run folder, where report.md sits).
import { relative } from 'node:path';

export type Journey = {
  title: string;
  status: string;
  durationMs: number;
  steps: { name: string; path: string }[];
  end?: string;
  video?: string;
  trace?: string;
  flaky?: boolean;
  firstError?: string;
};

type Attachment = { name?: string; contentType?: string; path?: string };
type ErrorInfo = { message?: string; value?: string };
type Result = { status?: string; duration?: number; attachments?: Attachment[]; error?: ErrorInfo; errors?: ErrorInfo[] };
type Spec = { file?: string; title?: string; tests?: { results?: Result[] }[] };
type Suite = { specs?: Spec[]; suites?: Suite[] };

const asArray = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
const specsIn = (suite: Suite): Spec[] => [...asArray<Spec>(suite.specs), ...asArray<Suite>(suite.suites).flatMap(specsIn)];
const stripAnsi = (text: string): string => text.replace(/\x1b\[[0-9;]*m/g, '');

const firstErrorText = (r: Result): string => {
  const raw = r.error?.message ?? asArray<ErrorInfo>(r.errors).find((e) => e.message)?.message
    ?? r.error?.value ?? asArray<ErrorInfo>(r.errors).find((e) => e.value)?.value
    ?? r.status ?? 'failed';
  return stripAnsi(raw);
};

const STEP = /^\d+ /;

export const attachedSteps = (json: unknown) =>
  asArray<Suite>((json as { suites?: unknown } | null)?.suites).flatMap(specsIn).flatMap(spec =>
    asArray<{ results?: Result[] }>(spec.tests).flatMap(test => {
      const last = asArray<Result>(test.results).at(-1);
      return asArray<Attachment>(last?.attachments).flatMap(({ name }) =>
        name && STEP.test(name) ? [{ file: spec.file, title: spec.title, name }] : []);
    }));

const flakyMeta = (results: readonly Result[], last: Result): Pick<Journey, 'flaky' | 'firstError'> => {
  if (last.status !== 'passed') return {};
  const failed = results.slice(0, -1).find((r) => r.status && r.status !== 'passed');
  return failed ? { flaky: true, firstError: firstErrorText(failed) } : {};
};

const stepLinks = (files: readonly Attachment[], runDir: string) =>
  files.filter((a) => a.contentType === 'image/png' && STEP.test(a.name ?? ''))
    .map((a) => ({ name: a.name ?? '', path: relative(runDir, a.path ?? '') }));

const journey = (spec: Spec, runDir: string): Journey[] => {
  const results = asArray<{ results?: Result[] }>(spec.tests).flatMap((t) => asArray<Result>(t.results));
  const last = results.at(-1);
  if (!last) return [];
  const files = asArray<Attachment>(last.attachments).filter((a) => a.path);
  const link = (key: 'end' | 'video' | 'trace', name: string) => {
    const path = files.find((a) => a.name === name)?.path;
    return path ? { [key]: relative(runDir, path) } : {};
  };
  return [{
    title: spec.title ?? '',
    status: last.status ?? 'unknown',
    durationMs: Math.round(last.duration ?? 0),
    steps: stepLinks(files, runDir),
    ...link('end', 'screenshot'), ...link('video', 'video'), ...link('trace', 'trace'),
    ...flakyMeta(results, last),
  }];
};

export const journeysFrom = (json: unknown, runDir: string): Journey[] =>
  asArray<Suite>((json as { suites?: unknown } | null)?.suites).flatMap(specsIn).flatMap((s) => journey(s, runDir));

/** The journey ids (J1, J2, …) listed under Features in the verification map: the journeys a verify run must drive. */
export const featureIds = (map: string): string[] => map.split('\n').reduce<{ inside: boolean; ids: string[] }>((acc, line) => {
  const heading = /^## (.+?)\s*$/.exec(line);
  if (heading) return { ...acc, inside: heading[1] === 'Features' };
  const id = acc.inside ? /^- \[(J\d+)\b/.exec(line)?.[1] : undefined;
  return id ? { ...acc, ids: [...acc.ids, id] } : acc;
}, { inside: false, ids: [] }).ids;

const duplicateJourneys = (journeys: readonly Journey[]): string[] => {
  const counts = new Map<string, number>();
  for (const j of journeys) counts.set(j.title, (counts.get(j.title) ?? 0) + 1);
  return [...counts].filter(([, n]) => n > 1).map(([title, n]) => `${title} listed ${n} times`);
};

/** Why the e2e step cannot count as passed: a journey that did not pass, was listed twice, or a mapped journey that did not run. */
export const journeyGaps = (journeys: readonly Journey[], ids: readonly string[]): string[] => [
  ...journeys.filter((j) => j.status !== 'passed').map((j) => `${j.title}: ${j.status}`),
  ...duplicateJourneys(journeys),
  ...ids.filter((id) => !journeys.some((j) => j.title.startsWith(`${id} `))).map((id) => `${id} is in the verification map but did not run`),
];
