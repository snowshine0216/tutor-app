// Per-lesson kept draft and history for 读题追问 (T159): survives tab changes, retake and restore.
// Kept entries are pruned to at most the current lesson and the backed-up whole page.
import type { Turn } from '@tutor/shared';
import type { Store } from '../keep';

type FollowUpEntry = { draft: string; history: Turn[] };
export type FollowUpMap = Readonly<Record<string, FollowUpEntry>>;

export const FOLLOWUP_KEY = 'read.followup';
const EMPTY_ENTRY: FollowUpEntry = { draft: '', history: [] };
export const EMPTY_FOLLOWUP_MAP: FollowUpMap = {};

export const readFollowUp = (map: FollowUpMap, id: string): FollowUpEntry => map[id] ?? EMPTY_ENTRY;

const pruneFollowUp = (map: FollowUpMap, keepIds: readonly string[]): FollowUpMap => {
  const allowed = new Set(keepIds.filter(Boolean));
  const entries = Object.entries(map).filter(([id]) => allowed.has(id));
  return entries.length === Object.keys(map).length ? map : Object.fromEntries(entries);
};

export const pruneFollowUpInStore = (all: Store, keepIds: readonly string[]): Store => {
  const current = all[FOLLOWUP_KEY] as FollowUpMap | undefined;
  if (!current) return all;
  const next = pruneFollowUp(current, keepIds);
  return next === current ? all : { ...all, [FOLLOWUP_KEY]: next };
};

export const setFollowUpDraft = (map: FollowUpMap, id: string, draft: string): FollowUpMap => {
  const prev = readFollowUp(map, id);
  return { ...map, [id]: { ...prev, draft } };
};

// If the origin lesson was already pruned (new photo / restore), drop the late answer instead of resurrecting it.
export const settleFollowUpTurn = (map: FollowUpMap, id: string, turn: Turn | null, sent: string): FollowUpMap => {
  if (!(id in map)) return map;
  const prev = map[id];
  const history = turn ? [...prev.history.slice(-5), turn] : prev.history;
  const draft = prev.draft === sent ? '' : prev.draft;
  return { ...map, [id]: { draft, history } };
};
