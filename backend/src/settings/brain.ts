import type { Db } from '../store/db';
import type { BrainPick, BrainSlot } from '../deps';
import type { BrainChoice } from '../brain/defaults';
import { loadSettings } from './repo';

// Settings are read on every call, so a change applies to the very next request.
export const settingsBrainFor = (db: Db, pick: (c: BrainChoice) => BrainPick) =>
  (slot: BrainSlot): BrainPick => pick(loadSettings(db)[slot]);
