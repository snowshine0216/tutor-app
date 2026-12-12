// Grading eval: each case goes through the app's own grading path (prompt → reply → parse → calculator), with no
// grading cache, so the run measures the model and our code, not a stored answer (docs/SPEC-qa.md Rule 4).
import { itemStatus, type GradedItem } from '@tutor/shared';
import { gradePhoto } from '../../../backend/src/brain/grade';
import { sumSpend } from '../../../backend/src/lab/run';
import { priceCurrency, toBoth } from '../../../backend/src/usage/cost';
import type { GradeSubject } from '../../../backend/src/brain/prompts';
import type { BrainProvider, Effort, ImageInput } from '../../../backend/src/brain/types';
import type { UsageRow } from '../../../backend/src/usage/ledger';
import type { CaseRun, EvalTruth, Reading } from './metrics';
import { budgetProblem, withinBudget } from './budget';
import { recording, type Recorded } from './replies';

export type EvalCase = { id: string; subject: GradeSubject; truth: EvalTruth; image: () => ImageInput };
export type Job = { c: EvalCase; repeat: number; effort: Effort; provider: () => BrainProvider };
export type JobRun = CaseRun & { error?: string };
type RunInput = { provider: BrainProvider; effort: Effort; c: EvalCase; repeat: number; now: () => Date; replay?: boolean; budgetCny?: number; spentCny?: number; fx?: number };

// Replay never reads the photo (the real set's photos stay where they are, QD4).
const NO_PHOTO: ImageInput = { mime: 'image/png', base64: '' };

const readingsOf = (items: readonly GradedItem[]): Reading[] =>
  items.map((it) => ({ n: it.n, part: it.part, question: it.question, student_answer: it.student_answer, read_confidence: it.read_confidence, mark: itemStatus(it) }));

export const runCase = async (input: RunInput): Promise<{ run: JobRun; recorded: Recorded }> => {
  const { provider, effort, c, repeat, now } = input;
  const rec = recording(provider);
  const rows: UsageRow[] = []; // this case's calls, collected here and never written to any database
  const head = { case: c.id, model: provider.model, effort, repeat };
  const spend = () => {
    const s = sumSpend(rows);
    return { latencyMs: s.latencyMs, cost: s.cost, currency: rows.length ? s.currency : priceCurrency(provider.model) };
  };
  const currentCny = () => { const s = spend(); return (input.spentCny ?? 0) + toBoth(s.cost, s.currency === 'CNY' ? 'CNY' : 'USD', input.fx ?? 7.1).cny; };
  const recorded = (): Recorded => ({ ...head, provider: provider.id, calls: rec.calls });
  try {
    const g = await gradePhoto({ provider: withinBudget(rec.provider, currentCny, input.budgetCny), effort, record: (r) => rows.push(r), now },
      { image: input.replay ? NO_PHOTO : c.image(), subject: c.subject, purpose: 'eval' });
    return { run: { ...head, ok: true, ...spend(), items: readingsOf(g.items) }, recorded: recorded() };
  } catch (e) {
    return { run: { ...head, ok: false, ...spend(), items: [], error: (e as Error).message }, recorded: recorded() };
  }
};

type RunOptions = { now: () => Date; replay?: boolean; budgetCny?: number; fx?: number };
export type JobsResult = { runs: JobRun[]; recorded: Recorded[]; spentCny: number; stopped?: string };

const cnyOf = (r: CaseRun, fx: number) => toBoth(r.cost, r.currency === 'CNY' ? 'CNY' : 'USD', fx).cny;

/** One job after another; with a budget, no new call starts once the spend has reached it. */
export const runJobs = async (jobs: readonly Job[], o: RunOptions): Promise<JobsResult> => {
  const step = async (acc: JobsResult, job: Job): Promise<JobsResult> => {
    if (acc.stopped) return acc;
    if (o.budgetCny !== undefined && acc.spentCny >= o.budgetCny) {
      return { ...acc, stopped: `stopped at the budget: spent ¥${acc.spentCny.toFixed(4)} of ¥${o.budgetCny}` };
    }
    const { run, recorded } = await runCase({ provider: job.provider(), effort: job.effort, c: job.c, repeat: job.repeat, now: o.now, replay: o.replay, budgetCny: o.budgetCny, spentCny: acc.spentCny, fx: o.fx });
    const spentCny = acc.spentCny + cnyOf(run, o.fx ?? 7.1);
    return { runs: [...acc.runs, run], recorded: [...acc.recorded, recorded], spentCny, stopped: budgetProblem(spentCny, o.budgetCny) };
  };
  return jobs.reduce<Promise<JobsResult>>(async (acc, job) => step(await acc, job), Promise.resolve({ runs: [], recorded: [], spentCny: 0 }));
};
