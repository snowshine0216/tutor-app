// The note-pick eval's calls (F08), one case a call as the app asks them. Each goes through the app's own path
// (chooseForItems, notePicker: same prompt, parser, retry, time limit and keyword fallback), live or replayed.
// Nothing is written to any database.
import { createHash } from 'node:crypto';
import type { Entry } from '@tutor/shared';
import { fakeProvider } from '../../../backend/src/brain/fake';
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
export type Question = { from: Loaded; repeat: number; asked: Case };
export type PickRecord = {
  key: string; set: Loaded['name']; repeat: number; case: number;
  provider: BrainProviderId; model: string; effort: string; calls: RecordedCall[];
  /** sha256 of the prompt as sent; a committed recording keeps these in prompts.json beside it. */
  prompt?: string;
};
export type Done = {
  question: Question; got: string[]; fellBack: boolean; unrecorded: boolean;
  rows: UsageRow[]; latencies: number[]; cny: number; record?: PickRecord;
};
export type Options = {
  effort: Effort; now: () => Date; fx: number; budgetCny?: number;
  providerFor: (key: string, question: Question) => BrainProvider | undefined;
};

// The eval waits for every reply, so that its cost is counted; a reply over the app's limit is then dropped.
const EVAL_WAIT = { limitMs: 600_000, totalMs: 600_000 };

export const questionsOf = (sets: readonly Loaded[], repeats: number): Question[] =>
  Array.from({ length: repeats }, (_, r) => sets.flatMap((from) => from.set.cases.map((asked) => ({ from, repeat: r + 1, asked })))).flat();

export const asksModel = ({ from, asked }: Question) => from.set.notes.some((n) => n.subject === asked.subject);

// Notes the hash of each prompt on its way to the model: what the app really sends, whatever built it.
const hashing = (p: BrainProvider, sent: string[]): BrainProvider => ({
  ...p,
  complete: (req) => {
    sent.push(createHash('sha256').update(req.prompt).digest('hex'));
    return p.complete(req);
  },
});

// The made-up notes are all shorter than what the prompt offers, so their hashes cannot show what is cut. One
// synthetic note with a long title, a long body and 易错点, sent through the app's own path, does.
const LONG: Entry = {
  id: 1, subject: 'math', topic: '长标题'.repeat(60), note: `第一行\n\n第二行 ${'字'.repeat(300)}`, pitfalls: '易错点',
  state: 'learned', learnedOn: '', updated: 0,
};
export const LONG_NOTE = 'long-note';
export const longNotePrompt = async (): Promise<string> => {
  const sent: string[] = [];
  const provider = hashing(fakeProvider(['{"items":[{"i":0,"notes":[]}]}']), sent);
  const pick = notePicker({ provider, effort: 'low', record: () => {}, now: () => new Date() }, 'eval');
  await chooseForItems([LONG], 'math', [{ question: '8 + 5 =', skill: '进位加法' }], pick);
  return sent[0] ?? '';
};

const callPicker = async (provider: BrainProvider, o: Options, spentCny: number, args: Parameters<Picker>) => {
  const sent: string[] = [];
  const rec = recording(provider);
  const rows: UsageRow[] = []; // this question's calls, kept here only
  const cny = () => {
    const s = sumSpend(rows);
    return toBoth(s.cost, s.currency, o.fx).cny;
  };
  const d = { provider: withinBudget(hashing(rec.provider, sent), () => spentCny + cny(), o.budgetCny), effort: o.effort, record: (r: UsageRow) => { rows.push(r); }, now: o.now };
  const answers = await notePicker(d, 'eval', EVAL_WAIT)(...args);
  const latencies = rec.calls.flatMap((c) => ('latencyMs' in c ? [c.latencyMs] : []));
  const slow = latencies.reduce((a, b) => a + b, 0) > PICK_LIMIT_MS;
  return { answer: slow ? undefined : answers?.[0], rows, latencies, cny: cny(), calls: rec.calls, prompt: sent[0] };
};

type Asked = { key: string; provider: BrainProvider } & Awaited<ReturnType<typeof callPicker>>;

const doneOf = (question: Question, o: Options, got: string[], call: Asked | undefined, unrecorded: boolean): Done => {
  const record = call && {
    key: call.key, set: question.from.name, repeat: question.repeat, case: question.asked.id,
    provider: call.provider.id, model: call.provider.model, effort: o.effort, calls: call.calls, prompt: call.prompt,
  };
  return {
    question, got, record, unrecorded, fellBack: Boolean(call) && call?.answer === undefined,
    rows: call?.rows ?? [], latencies: call?.latencies ?? [], cny: call?.cny ?? 0,
  };
};

const askOne = async (question: Question, o: Options, spentCny: number): Promise<Done> => {
  const seen: { call?: Asked; unrecorded?: boolean } = {};
  const pick: Picker = async (...args) => {
    const key = createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0, 16); // what was asked
    const provider = o.providerFor(key, question);
    if (!provider) { seen.unrecorded = true; return undefined; }
    seen.call = { key, provider, ...await callPicker(provider, o, spentCny, args) };
    return [seen.call.answer];
  };
  const { from, asked: { subject, question: text, skill } } = question;
  const [chosen] = await chooseForItems(entriesOf(from.set), subject, [{ question: text, skill }], pick);
  const got = chosen.notes.map((n) => from.set.notes[n.id - 1].id);
  return doneOf(question, o, got, seen.call, Boolean(seen.unrecorded));
};

type Run = { done: Done[]; spentCny: number; stopped?: string };

const next = async (acc: Run, question: Question, o: Options): Promise<Run> => {
  if (acc.stopped) return acc;
  const before = asksModel(question) ? budgetProblem(acc.spentCny, o.budgetCny) : undefined;
  if (before) return { ...acc, stopped: before };
  const done = await askOne(question, o, acc.spentCny);
  const spentCny = acc.spentCny + done.cny;
  const refused = done.rows.some((r) => r.error?.startsWith('stopped at the budget')); // a retry was not allowed
  return refused ? { ...acc, spentCny, stopped: budgetProblem(spentCny, o.budgetCny) } : { done: [...acc.done, done], spentCny };
};

/** One call after another; with a budget, no new call starts once the spend has reached it. */
export const askAll = (questions: readonly Question[], o: Options) =>
  questions.reduce<Promise<Run>>(async (acc, question) => next(await acc, question, o), Promise.resolve({ done: [], spentCny: 0 }));
