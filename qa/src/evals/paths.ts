// Where the committed eval files live.
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Baselines and the synthetic set's recorded replies; only the parent commits here (S4). */
export const BASELINES = fileURLToPath(new URL('../../evals/baselines', import.meta.url));
export const SYNTHETIC_REPLIES = join(BASELINES, 'grading-synthetic-replies.json');

/** A path the user typed, resolved from where they ran npm (npm runs workspace scripts from qa/). */
export const fromCaller = (p: string): string => resolve(process.env.INIT_CWD ?? process.cwd(), p);

/** The live practice run the parent's labels are drawn from, and the label sheet itself (T53b). */
export const PRACTICE_DIR = fileURLToPath(new URL('../../evals/practice', import.meta.url));
export const LIVE_PRACTICE = join(PRACTICE_DIR, 'live-20261212-63737ad-deepseek-low.replies.json');
export const LABELS = join(PRACTICE_DIR, 'labels.yaml');
