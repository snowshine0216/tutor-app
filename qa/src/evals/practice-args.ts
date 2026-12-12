// Pure: the arguments of `npm run eval -- practice` (docs/SPEC-qa.md §3, T53).
import { parseArgs } from 'node:util';
import { EFFORTS, type BrainProviderId, type Effort } from '../../../backend/src/brain/types';

export type PracticeArgs = {
  suite: 'practice'; mode: 'replay' | 'live';
  /** real: the app's own recorded calls (her mistakes in them: read in place, never committed); synthetic: skills and the synthetic sheets. */
  set: 'real' | 'synthetic';
  subject: 'math' | 'chinese' | 'english'; skills: 'all' | string[]; sets: number; budgetCny: number;
  providers?: BrainProviderId[]; effort?: Effort; from?: string; data?: string;
};

export const PRACTICE_USAGE = 'npm run eval -- practice [--mode replay|live] [--set real|synthetic] [--subject math|chinese|english] [--skills all|a,b] [--sets K] [--models deepseek,qwen] [--effort low] [--budget ¥] [--from replies.json] [--data dataDir]';

const fail = (msg: string): never => { throw new Error(`${msg}\nUsage: ${PRACTICE_USAGE}`); };
const oneOf = <T extends string>(flag: string, v: string, allowed: readonly T[]): T =>
  (allowed.includes(v as T) ? (v as T) : fail(`${flag} must be one of ${allowed.join(', ')} (got ${v})`));
const number = (flag: string, v: string, ok: (n: number) => boolean): number => {
  const n = Number(v);
  return Number.isFinite(n) && ok(n) ? n : fail(`${flag} is not valid: ${v}`);
};

const OPTIONS = ['mode', 'set', 'subject', 'skills', 'sets', 'models', 'effort', 'budget', 'from', 'data'] as const;

export const parsePracticeArgs = (argv: readonly string[]): PracticeArgs => {
  const { values: v } = (() => {
    try {
      return parseArgs({ args: [...argv], allowPositionals: true, options: Object.fromEntries(OPTIONS.map((o) => [o, { type: 'string' as const }])) });
    } catch (e) {
      return fail((e as Error).message);
    }
  })() as { values: Partial<Record<(typeof OPTIONS)[number], string>> };
  const mode = oneOf('--mode', v.mode ?? 'replay', ['replay', 'live']);
  const set = oneOf('--set', v.set ?? (mode === 'live' || v.from ? 'synthetic' : 'real'), ['real', 'synthetic']);
  if (mode === 'live' && set === 'real') fail('a live run asks for new practice: use --set synthetic (her own calls are only replayed)');
  return {
    suite: 'practice', mode, set,
    subject: oneOf('--subject', v.subject ?? 'math', ['math', 'chinese', 'english']),
    skills: !v.skills || v.skills === 'all' ? 'all' : v.skills.split(',').map((s) => s.trim()).filter(Boolean),
    sets: number('--sets', v.sets ?? '3', (n) => Number.isInteger(n) && n >= 1 && n <= 10),
    budgetCny: number('--budget', v.budget ?? '2', (n) => n > 0),
    ...(v.models ? { providers: v.models.split(',').map((m) => oneOf('--models', m.trim(), ['deepseek', 'qwen'] as const)) } : {}),
    ...(v.effort ? { effort: oneOf('--effort', v.effort, EFFORTS) } : {}),
    ...(v.from ? { from: v.from } : {}),
    ...(v.data ? { data: v.data } : {}),
  };
};
