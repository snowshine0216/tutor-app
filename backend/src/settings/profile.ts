import { resolveProfile, type GradePack, type ResolvedProfile } from '@tutor/shared';
import type { Db } from '../store/db';
import { loadSettings } from './repo';

export const loadProfile = (db: Db, packs?: readonly GradePack[]): ResolvedProfile =>
  resolveProfile(loadSettings(db, packs), packs);
