// Where the committed eval files live.
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Baselines and the synthetic set's recorded replies; only the parent commits here (S4). */
export const BASELINES = fileURLToPath(new URL('../../evals/baselines', import.meta.url));
export const SYNTHETIC_REPLIES = join(BASELINES, 'grading-synthetic-replies.json');

/** A path the user typed, resolved from where they ran npm (npm runs workspace scripts from qa/). */
export const fromCaller = (p: string): string => resolve(process.env.INIT_CWD ?? process.cwd(), p);
