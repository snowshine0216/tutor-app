// Pure: turn the steps of one `npm run verify` into a report, its markdown and its exit code.
import type { Journey } from './journeys';

export type StepStatus = 'pass' | 'fail' | 'skip';
export type Step = { name: string; command: string; status: StepStatus; durationMs: number; output: string };
export type ReportInput = { sha: string; dirty: boolean; startedAt: string; steps: readonly Step[]; journeys?: readonly Journey[] };
export type Report = ReportInput & { ok: boolean; failed: string[]; skipped: string[]; durationMs: number };

const namesWith = (steps: readonly Step[], status: StepStatus) => steps.filter((s) => s.status === status).map((s) => s.name);

export const buildReport = (input: ReportInput): Report => {
  const failed = namesWith(input.steps, 'fail');
  const skipped = namesWith(input.steps, 'skip');
  return {
    ...input,
    steps: [...input.steps],
    failed,
    skipped,
    ok: input.steps.length > 0 && failed.length === 0 && skipped.length === 0,
    durationMs: input.steps.reduce((sum, s) => sum + s.durationMs, 0),
  };
};

export const exitCode = (r: Report): number => (r.ok ? 0 : 1);

export const runDirName = (startedAt: string, sha: string): string =>
  `${startedAt.slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${sha.slice(0, 7)}`;

export const tail = (text: string, lines: number): string => text.split('\n').slice(-lines).join('\n');

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

// Angle brackets keep a link intact even if a path has spaces or parentheses.
const link = (text: string, path: string) => `[${text}](<${path}>)`;

const journeyFiles = (j: Journey): string => {
  const parts = [
    ...(j.video ? [link('video', j.video)] : []),
    ...(j.trace ? [link('trace', j.trace)] : []),
    ...(j.end ? [link('end', j.end)] : []),
    ...(j.steps.length ? [`steps: ${j.steps.map((x) => link(x.name, x.path)).join(', ')}`] : []),
  ];
  return parts.length ? parts.join(' · ') : 'no files';
};

const journeysBlock = (journeys: readonly Journey[]): string[] => (journeys.length ? [
  '',
  '## Journeys',
  '',
  '| Journey | Result | Time | Proof |',
  '|---|---|---|---|',
  ...journeys.map((j) => `| ${j.title} | ${j.status} | ${seconds(j.durationMs)} | ${journeyFiles(j)} |`),
] : []);

const failureBlock = (s: Step) => [`### ${s.name} (${s.command})`, '```', tail(s.output, 40), '```'].join('\n');

export const renderMarkdown = (r: Report): string => [
  `# verify: ${r.ok ? 'PASS' : 'FAIL'}`,
  '',
  `Commit \`${r.sha}\` · started ${r.startedAt} · ${seconds(r.durationMs)}`,
  ...(r.dirty ? ['', '**Warning: the tree had uncommitted changes, so this run cannot serve as evidence.**'] : []),
  '',
  '| Step | Result | Time |',
  '|---|---|---|',
  ...r.steps.map((s) => `| ${s.name} | ${s.status} | ${seconds(s.durationMs)} |`),
  ...journeysBlock(r.journeys ?? []),
  ...r.steps.filter((s) => s.status === 'fail').flatMap((s) => ['', failureBlock(s)]),
  '',
].join('\n');
