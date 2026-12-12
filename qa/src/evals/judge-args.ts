// Pure: the arguments of `npm run eval:labels` and `npm run eval:judge` (T53b). A typo in --mode or --budget is
// refused here, so it can never take the live path or leave a run without a working budget (P3 review #7).
import { parseArgs } from 'node:util';

export type JudgeArgs = { cmd: 'labels' | 'judge'; mode: 'replay' | 'live'; budgetCny: number; from?: string; labels?: string };

export const JUDGE_USAGE = 'npm run eval:labels [-- --from <practice replies.json>] | npm run eval:judge [-- --mode replay|live --from <judge replies.json> --budget ¥ --labels <sheet>]';

const fail = (msg: string): never => { throw new Error(`${msg}\nUsage: ${JUDGE_USAGE}`); };

export const parseJudgeArgs = (argv: readonly string[]): JudgeArgs => {
  const [cmd, ...rest] = argv;
  if (cmd !== 'labels' && cmd !== 'judge') return fail(`the command is labels or judge (got ${cmd ?? 'nothing'})`);
  const { values: v } = (() => {
    try {
      return parseArgs({ args: rest, options: { from: { type: 'string' }, mode: { type: 'string' }, budget: { type: 'string' }, labels: { type: 'string' } } });
    } catch (e) {
      return fail((e as Error).message);
    }
  })();
  const mode = v.mode ?? 'replay';
  if (mode !== 'replay' && mode !== 'live') return fail(`--mode must be one of replay, live (got ${mode})`);
  const budgetCny = Number(v.budget ?? '1');
  if (!Number.isFinite(budgetCny) || budgetCny <= 0) return fail(`--budget is not valid: ${v.budget}`);
  return { cmd, mode, budgetCny, ...(v.from ? { from: v.from } : {}), ...(v.labels ? { labels: v.labels } : {}) };
};
