// Pure: which runs an eval makes (replay: the recorded ones; live: every case × model × repeat), and its report.
import type { BrainProvider, Effort } from '../../../backend/src/brain/types';
import type { EvalCase, Job } from './grading';
import type { Metrics } from './metrics';
import { replayProvider, type Recorded } from './replies';
import type { EvalArgs } from './args';

const label = (r: Recorded) => `${r.case} (${r.model}/${r.effort} #${r.repeat})`;

export const replayJobs = (cases: readonly EvalCase[], recorded: readonly Recorded[], only: Pick<EvalArgs, 'providers' | 'effort'>) => {
  const byId = new Map(cases.map((c) => [c.id, c] as const));
  const wanted = recorded.filter((r) => (!only.providers || only.providers.includes(r.provider)) && (!only.effort || r.effort === only.effort));
  return {
    jobs: wanted.filter((r) => byId.has(r.case)).map((r): Job => ({
      c: byId.get(r.case) as EvalCase, repeat: r.repeat, effort: r.effort as Effort, provider: () => replayProvider(r),
    })),
    unmatched: wanted.filter((r) => !byId.has(r.case)).map(label),
  };
};

export const liveJobs = (cases: readonly EvalCase[], providers: readonly BrainProvider[], effort: Effort, repeats: number): Job[] =>
  providers.flatMap((p) => cases.flatMap((c) => Array.from({ length: repeats }, (_, repeat): Job => ({ c, repeat, effort, provider: () => p }))));

type ReportInput = {
  suite: string; set: string; mode: string; sha: string; at: string; metrics: readonly Metrics[]; spentCny: number; notes: readonly string[];
};

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
// T52d: a right answer shown ✗ (silent: not asked first), and a mistake shown ✓; "—" when nothing had an expected mark.
const marks = (m: Metrics) => (m.marked && m.silentWrongMarkRate !== null
  ? `${m.silentWrongMarks} (${pct(m.silentWrongMarkRate)}) / ${m.wrongMarks} | ${m.missedMistakes}` : '— | —');
const row = (m: Metrics) => `| ${m.model} | ${m.effort} | ${m.silentMisreads} (${pct(m.silentMisreadRate)}) | ${pct(m.accuracy)} (${m.correct}/${m.blanks}) | ` +
  `${pct(m.confirmRate)} | ${m.guessedSkipped} | ${m.extra} / ${m.missed} | ${m.agreement === null ? '—' : pct(m.agreement)} | ` +
  `${secs(m.p50Ms)} / ${secs(m.p90Ms)} | ${m.costPerSheet.toFixed(4)} ${m.currency} | ${m.runs} (${m.failed} failed) | ${marks(m)} |`;

export const evalMarkdown = (r: ReportInput): string => [
  `# eval ${r.suite}: ${r.set} set, ${r.mode}`,
  '',
  `Commit \`${r.sha}\` · ${r.at} · spent ¥${r.spentCny.toFixed(4)}${r.mode === 'replay' ? ' (replay is free; cost per sheet is what the recorded calls cost)' : ''}`,
  '',
  ...(r.metrics.length ? [
    '| Model | Effort | Silent misreads | Accuracy per blank | Confirm rate | Guessed cut-off | Extra / missed | Agreement | p50 / p90 | Cost per sheet | Runs | Wrong marks: silent / all | Mistakes marked right |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...r.metrics.map(row),
  ] : ['No runs.']),
  ...(r.notes.length ? ['', ...r.notes.map((n) => `- ${n}`)] : []),
  '',
].join('\n');

/** `name`, or `name-2`, `name-3`… when taken: two runs in the same second (same stamp and commit) keep both results. */
export const freeName = (name: string, taken: (n: string) => boolean, k = 2): string =>
  !taken(name) ? name : taken(`${name}-${k}`) ? freeName(name, taken, k + 1) : `${name}-${k}`;
