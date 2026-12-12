// The practice eval's jobs (T53): each goes through the app's own path (makePractice / explainItems: same prompt,
// same single retry on an unreadable reply), every reply is recorded, and the last reply is checked as sent, before
// the app's clean-up, so a question the app drops still counts against the model. Nothing is written to any database.
import { makePractice } from '../../../backend/src/brain/practice';
import { explainItems } from '../../../backend/src/brain/explain';
import { sumSpend } from '../../../backend/src/lab/run';
import { priceCurrency, toBoth } from '../../../backend/src/usage/cost';
import type { BrainProvider, BrainProviderId, Effort } from '../../../backend/src/brain/types';
import type { UsageRow } from '../../../backend/src/usage/ledger';
import { checkExplain, type ExplainSource } from './explain';
import { checkPractice, type PracticeSource } from './practice';
import type { CheckedRun } from './practice-report';
import { budgetProblem, withinBudget } from './budget';
import { recording, type RecordedCall } from './replies';

export type PracticeJob = { id: string; kind: 'practice'; practice: PracticeSource } | { id: string; kind: 'explain'; explain: ExplainSource };
export type PracticeRecorded = PracticeJob & { provider: BrainProviderId; model: string; effort: string; calls: RecordedCall[] };

/** The deterministic checks of one reply, as the model sent it. */
export const checkRaw = (job: PracticeJob, raw: string) =>
  (job.kind === 'practice' ? checkPractice(job.practice, raw).findings : checkExplain(job.explain, raw).findings);

const lastText = (calls: readonly RecordedCall[]) => [...calls].reverse().find((c): c is Extract<RecordedCall, { text: string }> => 'text' in c)?.text;

const appPath = (job: PracticeJob, d: Parameters<typeof makePractice>[0]) =>
  (job.kind === 'practice' ? makePractice(d, job.practice) : explainItems(d, { ...job.explain, worksheetId: job.id }));

type Options = { effort: Effort; now: () => Date; fx: number; budgetCny?: number };
export type PracticeJobsResult = { runs: CheckedRun[]; recorded: PracticeRecorded[]; spentCny: number; stopped?: string };

const runOne = async (job: PracticeJob, provider: BrainProvider, o: Options, spentCny: number) => {
  const rec = recording(provider);
  const rows: UsageRow[] = []; // this job's calls, kept here only
  const spent = () => { const s = sumSpend(rows); return spentCny + toBoth(s.cost, rows.length ? s.currency : priceCurrency(provider.model), o.fx).cny; };
  const error = await appPath(job, { provider: withinBudget(rec.provider, spent, o.budgetCny), effort: o.effort, record: (r) => rows.push(r), now: o.now })
    .then(() => undefined, (e: Error) => e.message);
  const raw = lastText(rec.calls);
  const s = sumSpend(rows);
  const currency = rows.length ? s.currency : priceCurrency(provider.model);
  const run: CheckedRun = {
    id: job.id, kind: job.kind, model: provider.model, effort: o.effort, latencyMs: s.latencyMs, cost: s.cost, currency,
    findings: raw === undefined ? [] : checkRaw(job, raw), ...(error ? { error } : {}),
  };
  return { run, recorded: { ...job, provider: provider.id, model: provider.model, effort: o.effort, calls: rec.calls }, cny: toBoth(s.cost, currency, o.fx).cny };
};

/** One job after another; with a budget, no new call starts once the spend has reached it. */
export const runPracticeJobs = async (jobs: readonly { job: PracticeJob; provider: () => BrainProvider }[], o: Options): Promise<PracticeJobsResult> =>
  jobs.reduce<Promise<PracticeJobsResult>>(async (accP, { job, provider }) => {
    const acc = await accP;
    if (acc.stopped) return acc;
    if (o.budgetCny !== undefined && acc.spentCny >= o.budgetCny) return { ...acc, stopped: `stopped at the budget: spent ¥${acc.spentCny.toFixed(4)} of ¥${o.budgetCny}` };
    const r = await runOne(job, provider(), o, acc.spentCny);
    const spentCny = acc.spentCny + r.cny;
    return { runs: [...acc.runs, r.run], recorded: [...acc.recorded, r.recorded], spentCny, stopped: budgetProblem(spentCny, o.budgetCny) };
  }, Promise.resolve({ runs: [], recorded: [], spentCny: 0 }));

/** Free: the recorded replies of a live run through today's checks. */
export const replayPractice = (recorded: readonly PracticeRecorded[]): CheckedRun[] => recorded.map((r) => {
  const raw = lastText(r.calls);
  const { provider: _p, calls: _c, ...job } = r;
  return { id: r.id, kind: r.kind, model: r.model, effort: r.effort, findings: raw === undefined ? [] : checkRaw(job as PracticeJob, raw), ...(raw === undefined ? { error: 'no reply recorded' } : {}) };
});
