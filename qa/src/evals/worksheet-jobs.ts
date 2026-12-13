// The worksheet eval's jobs (I3, T69): each case goes through the app's own path (makeWorksheet for 知识库,
// makePractice with the selected mistakes for 学习情况), every model reply is recorded, and the sheet she would get is
// checked. Replay plays the recorded replies back through today's code: free. Nothing is written to any database.
import { makePractice } from '../../../backend/src/brain/practice';
import { makeWorksheet } from '../../../backend/src/brain/worksheet';
import { sumSpend } from '../../../backend/src/lab/run';
import { priceCurrency, toBoth } from '../../../backend/src/usage/cost';
import type { BrainDeps } from '../../../backend/src/brain/call';
import type { BrainProvider, Effort } from '../../../backend/src/brain/types';
import type { UsageRow } from '../../../backend/src/usage/ledger';
import { budgetProblem, withinBudget } from './budget';
import { recording, replayProvider, type Recorded } from './replies';
import { checkSheet, type SheetFinding, type SheetResult } from './worksheet-checks';
import type { SheetCase } from './worksheet-cases';

export type SheetRun = { id: string; model: string; effort: string; findings: SheetFinding[]; cost?: number; currency?: string; error?: string };
/** spentCny: what earlier models in the same run already spent (review #5). */
type Options = { effort: Effort; now: () => Date; fx: number; budgetCny?: number; spentCny?: number };

const appPath = async (c: SheetCase, d: BrainDeps): Promise<SheetResult> => {
  if (c.kind === 'worksheet') return makeWorksheet(d, c.entries, c.options, c.mistakes);
  const set = await makePractice(d, { subject: c.subject, skill: c.skill, mistakes: c.mistakes });
  return { items: set.items };
};

const checked = async (c: SheetCase, d: BrainDeps) =>
  appPath(c, d).then((r) => ({ findings: checkSheet(c, r) }), (e: Error) => ({ findings: [], error: e.message }));

const runOne = async (c: SheetCase, provider: BrainProvider, o: Options, spentCny: number) => {
  const rec = recording(provider);
  const rows: UsageRow[] = [];
  const currency = () => (rows.length ? sumSpend(rows).currency : priceCurrency(provider.model));
  const spent = () => spentCny + toBoth(sumSpend(rows).cost, currency(), o.fx).cny;
  const r = await checked(c, { provider: withinBudget(rec.provider, spent, o.budgetCny), effort: o.effort, record: (x) => rows.push(x), now: o.now });
  const cost = sumSpend(rows).cost;
  const run: SheetRun = { id: c.id, model: provider.model, effort: o.effort, cost, currency: currency(), ...r };
  const recorded: Recorded = { case: c.id, provider: provider.id, model: provider.model, effort: o.effort, repeat: 1, calls: rec.calls };
  return { run, recorded, cny: toBoth(cost, currency(), o.fx).cny };
};

export type SheetJobsResult = { runs: SheetRun[]; recorded: Recorded[]; spentCny: number; stopped?: string };

/** One case after another; with a budget, no new call starts once the spend has reached it. */
export const runSheetCases = async (cases: readonly SheetCase[], provider: BrainProvider, o: Options): Promise<SheetJobsResult> =>
  cases.reduce<Promise<SheetJobsResult>>(async (accP, c) => {
    const acc = await accP;
    if (acc.stopped) return acc;
    const r = await runOne(c, provider, o, acc.spentCny);
    const spentCny = acc.spentCny + r.cny;
    return { runs: [...acc.runs, r.run], recorded: [...acc.recorded, r.recorded], spentCny, stopped: budgetProblem(spentCny, o.budgetCny) };
  }, Promise.resolve({ runs: [], recorded: [], spentCny: o.spentCny ?? 0, stopped: budgetProblem(o.spentCny ?? 0, o.budgetCny) }));

/** Free: recorded replies through today's makeWorksheet / makePractice and checks. */
export const replaySheets = async (recorded: readonly Recorded[], cases: readonly SheetCase[], now: () => Date): Promise<SheetRun[]> =>
  Promise.all(recorded.map(async (rec) => {
    const c = cases.find((x) => x.id === rec.case);
    if (!c) return { id: rec.case, model: rec.model, effort: rec.effort, findings: [], error: 'no such case' };
    const r = await checked(c, { provider: replayProvider(rec), effort: rec.effort as Effort, record: () => undefined, now });
    return { id: c.id, model: rec.model, effort: rec.effort, ...r };
  }));
