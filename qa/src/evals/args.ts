// Pure: the arguments of `npm run eval` (docs/SPEC-qa.md §3).
import { parseArgs } from 'node:util';
import { EFFORTS, type BrainProviderId, type Effort } from '../../../backend/src/brain/types';

export type EvalArgs = {
  suite: 'grading'; mode: 'replay' | 'live'; set: 'synthetic' | 'real'; repeats: number; budgetCny: number;
  /** Live: which models to call (default qwen and deepseek). Replay: only these models' recorded runs (default all). */
  providers?: BrainProviderId[]; effort?: Effort;
  /** Replay: a replies.json written by a live run. */
  from?: string;
  /** The real set: the app's dataDir holding the Lab (opened read-only). */
  data?: string;
};

export const USAGE = 'npm run eval -- grading [--mode replay|live] [--set synthetic|real] [--models qwen,deepseek] [--effort off|low|medium|high] [--repeats N] [--budget ¥] [--from replies.json] [--data dataDir]';
const PROVIDERS: readonly BrainProviderId[] = ['qwen', 'deepseek'];

const fail = (msg: string): never => { throw new Error(`${msg}\nUsage: ${USAGE}`); };
const oneOf = <T extends string>(flag: string, v: string, allowed: readonly T[]): T =>
  (allowed.includes(v as T) ? (v as T) : fail(`${flag} must be one of ${allowed.join(', ')} (got ${v})`));
const number = (flag: string, v: string, ok: (n: number) => boolean): number => {
  const n = Number(v);
  return Number.isFinite(n) && ok(n) ? n : fail(`${flag} is not valid: ${v}`);
};

export const parseEvalArgs = (argv: readonly string[]): EvalArgs => {
  const parsed = (() => {
    try {
      return parseArgs({ args: [...argv], allowPositionals: true, options: {
        mode: { type: 'string' }, set: { type: 'string' }, models: { type: 'string' }, effort: { type: 'string' },
        repeats: { type: 'string' }, budget: { type: 'string' }, from: { type: 'string' }, data: { type: 'string' },
      } });
    } catch (e) {
      return fail((e as Error).message);
    }
  })();
  const { values: v, positionals } = parsed;
  const suite = positionals[0] ?? 'grading';
  if (suite === 'practice') fail('practice has its own arguments (parsePracticeArgs, T53)');
  if (suite !== 'grading') fail(`unknown suite ${suite}`);
  return {
    suite: 'grading',
    mode: oneOf('--mode', v.mode ?? 'replay', ['replay', 'live']),
    set: oneOf('--set', v.set ?? 'synthetic', ['synthetic', 'real']),
    repeats: number('--repeats', v.repeats ?? '1', (n) => Number.isInteger(n) && n >= 1 && n <= 10),
    budgetCny: number('--budget', v.budget ?? '5', (n) => n > 0),
    ...(v.models ? { providers: v.models.split(',').map((m) => oneOf('--models', m.trim(), PROVIDERS)) } : {}),
    ...(v.effort ? { effort: oneOf('--effort', v.effort, EFFORTS) } : {}),
    ...(v.from ? { from: v.from } : {}),
    ...(v.data ? { data: v.data } : {}),
  };
};
