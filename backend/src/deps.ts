import type { Config } from './config';
import type { Db } from './store/db';
import type { BrainProvider, Effort } from './brain/types';

export type BrainSlot = 'grading' | 'practice';
export type BrainPick = { provider: BrainProvider; effort: Effort } | { missing: string };

export type AppDeps = { config: Config; db: Db; brainFor: (slot: BrainSlot) => BrainPick };
