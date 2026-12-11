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
};

type Attachment = { name?: string; contentType?: string; path?: string };
type Result = { status?: string; duration?: number; attachments?: Attachment[] };
type Spec = { title?: string; tests?: { results?: Result[] }[] };
type Suite = { specs?: Spec[]; suites?: Suite[] };

const asArray = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
const specsIn = (suite: Suite): Spec[] => [...asArray<Spec>(suite.specs), ...asArray<Suite>(suite.suites).flatMap(specsIn)];

const STEP = /^\d+ /;

const journey = (spec: Spec, runDir: string): Journey[] => {
  const last = asArray<{ results?: Result[] }>(spec.tests).flatMap((t) => asArray<Result>(t.results)).at(-1);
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
    steps: files.filter((a) => a.contentType === 'image/png' && STEP.test(a.name ?? '')).map((a) => ({ name: a.name ?? '', path: relative(runDir, a.path ?? '') })),
    ...link('end', 'screenshot'),
    ...link('video', 'video'),
    ...link('trace', 'trace'),
  }];
};

export const journeysFrom = (json: unknown, runDir: string): Journey[] =>
  asArray<Suite>((json as { suites?: unknown } | null)?.suites).flatMap(specsIn).flatMap((s) => journey(s, runDir));
