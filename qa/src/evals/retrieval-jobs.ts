// The note-pick eval's calls (F08). Every batch goes through the app's own path (chooseForItems, notePicker: same
// prompt, parser, retry, time limit and keyword fallback), live or replayed. Nothing is written to any database.
import { createHash } from 'node:crypto';
import type { BrainProvider, BrainProviderId, Effort } from '../../../backend/src/brain/types';
import { notePicker, PICK_LIMIT_MS, type Picker } from '../../../backend/src/brain/pick';
import { sumSpend } from '../../../backend/src/lab/run';
import { chooseForItems } from '../../../backend/src/memory/notes';
import { toBoth } from '../../../backend/src/usage/cost';
import type { UsageRow } from '../../../backend/src/usage/ledger';
import { budgetProblem, withinBudget } from './budget';
import { recording, type RecordedCall } from './replies';
import { entriesOf, type Case, type ParsedSet } from './retrieval';

export type Loaded = { name: 'made-up' | 'private'; set: ParsedSet };
export type Batch = { from: Loaded; repeat: number; cases: Case[] };
export type PickRecord = {
  key: string; set: Loaded['name']; repeat: number; cases: number[];
  provider: BrainProviderId; model: string; effort: string; calls: RecordedCall[];
};
export type Done = {
  batch: Batch; got: string[][]; fellBack: number[]; unrecorded: number[];
  rows: UsageRow[]; latencies: number[]; cny: number; record?: PickRecord;
};
export type Options = {
  effort: Effort; now: () => Date; fx: number; budgetCny?: number;
  providerFor: (key: string, batch: Batch) => BrainProvider | undefined;
};

// The eval waits for every reply, so that its cost is counted; a reply over the app's limit is then dropped.
const EVAL_WAIT_MS = 600_000;

const chunks = <T>(list: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

const ofSet = (from: Loaded, repeat: number, size: number): Batch[] => {
  const { cases } = from.set;
  const subjects = [...new Set(cases.map((c) => c.subject))];
  const groups = subjects.flatMap((subject) => chunks(cases.filter((c) => c.subject === subject), size));
  return groups.map((group) => ({ from, repeat, cases: group }));
};

/** Like a real sheet: the questions of one call share a subject and a note set. */
export const batchesOf = (sets: readonly Loaded[], repeats: number, size: number): Batch[] =>
  Array.from({ length: repeats }, (_, r) => sets.flatMap((from) => ofSet(from, r + 1, size))).flat();

export const asksModel = ({ from, cases }: Batch) => from.set.notes.some((n) => n.subject === cases[0].subject);

const callPicker = async (provider: BrainProvider, o: Options, spentCny: number, args: Parameters<Picker>) => {
  const rec = recording(provider);
  const rows: UsageRow[] = []; // this batch's calls, kept here only
  const cny = () => {
    const s = sumSpend(rows);
    return toBoth(s.cost, s.currency, o.fx).cny;
  };
  const d = { provider: withinBudget(rec.provider, () => spentCny + cny(), o.budgetCny), effort: o.effort, record: (r: UsageRow) => { rows.push(r); }, now: o.now };
  const answers = await notePicker(d, 'eval', EVAL_WAIT_MS)(...args);
  const latencies = rec.calls.flatMap((c) => ('latencyMs' in c ? [c.latencyMs] : []));
  const slow = latencies.reduce((a, b) => a + b, 0) > PICK_LIMIT_MS;
  return { answers: slow ? undefined : answers, rows, latencies, cny: cny(), calls: rec.calls };
};

type Asked = { key: string; provider: BrainProvider } & Awaited<ReturnType<typeof callPicker>>;

const doneOf = (batch: Batch, o: Options, got: string[][], asked: Asked | undefined, unrecorded: boolean): Done => {
  const ids = batch.cases.map((c) => c.id);
  const record = asked && {
    key: asked.key, set: batch.from.name, repeat: batch.repeat, cases: ids,
    provider: asked.provider.id, model: asked.provider.model, effort: o.effort, calls: asked.calls,
  };
  return {
    batch, got, record, rows: asked?.rows ?? [], latencies: asked?.latencies ?? [], cny: asked?.cny ?? 0,
    fellBack: asked ? ids.filter((_, k) => asked.answers?.[k] === undefined) : [], unrecorded: unrecorded ? ids : [],
  };
};

const runBatch = async (batch: Batch, o: Options, spentCny: number): Promise<Done> => {
  const seen: { asked?: Asked; unrecorded?: boolean } = {};
  const pick: Picker = async (...args) => {
    const key = createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0, 16); // what was asked
    const provider = o.providerFor(key, batch);
    if (!provider) { seen.unrecorded = true; return undefined; }
    seen.asked = { key, provider, ...await callPicker(provider, o, spentCny, args) };
    return seen.asked.answers;
  };
  const items = batch.cases.map(({ question, skill }) => ({ question, skill }));
  const chosen = await chooseForItems(entriesOf(batch.from.set), batch.cases[0].subject, items, pick);
  const got = chosen.map((c) => c.notes.map((n) => batch.from.set.notes[n.id - 1].id));
  return doneOf(batch, o, got, seen.asked, Boolean(seen.unrecorded));
};

type Run = { done: Done[]; spentCny: number; stopped?: string };

const next = async (acc: Run, batch: Batch, o: Options): Promise<Run> => {
  if (acc.stopped) return acc;
  const before = asksModel(batch) ? budgetProblem(acc.spentCny, o.budgetCny) : undefined;
  if (before) return { ...acc, stopped: before };
  const done = await runBatch(batch, o, acc.spentCny);
  const spentCny = acc.spentCny + done.cny;
  const refused = done.rows.some((r) => r.error?.startsWith('stopped at the budget')); // a retry was not allowed
  return refused ? { ...acc, spentCny, stopped: budgetProblem(spentCny, o.budgetCny) } : { done: [...acc.done, done], spentCny };
};

/** One batch after another; with a budget, no new call starts once the spend has reached it. */
export const runBatches = (batches: readonly Batch[], o: Options) =>
  batches.reduce<Promise<Run>>(async (acc, batch) => next(await acc, batch, o), Promise.resolve({ done: [], spentCny: 0 }));
