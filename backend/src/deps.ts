import type { Config } from './config';
import type { Db } from './store/db';
import type { BrainProvider, Effort } from './brain/types';
import type { BrainChoice } from './brain/defaults';
import type { VoiceProvider } from './voice/types';

export type BrainSlot = 'grading' | 'practice';
export type BrainPick = { provider: BrainProvider; effort: Effort } | { missing: string };

export type AppDeps = {
  config: Config; db: Db;
  brainFor: (slot: BrainSlot) => BrainPick;
  pickBrain: (choice: BrainChoice) => BrainPick;
  voice?: () => VoiceProvider | { missing: string }; // defaults to Seeduplex from config (routes/voice.ts)
  videoFetch?: typeof fetch; // HappyWan transport; scripted in the QA server, the real fetch otherwise
};
