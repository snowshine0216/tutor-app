// Pure: the arguments of `npm run eval -- retrieval` (F08).
import { parseArgs } from 'node:util';

export type RetrievalArgs = {
  mode: 'replay' | 'live'; repeats: number; budgetCny: number; batch: number;
  /** Other case files than the committed made-up set and the private one. */
  cases?: string; privateCases?: string;
  /** Replay: the replies.json a live run wrote. */
  from?: string;
};

export const RETRIEVAL_USAGE = 'npm run eval -- retrieval [--mode replay|live] [--repeats N] [--budget ¥] [--batch N] [--cases file] [--private-cases file] [--from replies.json]';
const OPTIONS = ['mode', 'repeats', 'budget', 'batch', 'cases', 'private-cases', 'from'] as const;
const MAX_BATCH = 30; // the most items one /api/explain request takes

const fail = (msg: string): never => { throw new Error(`${msg}\nUsage: ${RETRIEVAL_USAGE}`); };
const number = (flag: string, v: string, ok: (n: number) => boolean): number => {
  const n = Number(v);
  return Number.isFinite(n) && ok(n) ? n : fail(`${flag} is not valid: ${v}`);
};
const whole = (flag: string, v: string, max: number) => number(flag, v, (n) => Number.isInteger(n) && n >= 1 && n <= max);
const modeOf = (v: string) => (v === 'live' || v === 'replay' ? v : fail(`--mode must be replay or live (got ${v})`));

const values = (argv: readonly string[]) => {
  try {
    return parseArgs({ args: [...argv], allowPositionals: true, options: Object.fromEntries(OPTIONS.map((o) => [o, { type: 'string' as const }])) })
      .values as Partial<Record<(typeof OPTIONS)[number], string>>;
  } catch (e) {
    return fail((e as Error).message);
  }
};

export const parseRetrievalArgs = (argv: readonly string[]): RetrievalArgs => {
  const v = values(argv);
  return {
    mode: modeOf(v.mode ?? 'replay'),
    repeats: whole('--repeats', v.repeats ?? '1', 10),
    budgetCny: number('--budget', v.budget ?? '2', (n) => n > 0),
    batch: whole('--batch', v.batch ?? '1', MAX_BATCH),
    ...(v.cases ? { cases: v.cases } : {}),
    ...(v['private-cases'] ? { privateCases: v['private-cases'] } : {}),
    ...(v.from ? { from: v.from } : {}),
  };
};
