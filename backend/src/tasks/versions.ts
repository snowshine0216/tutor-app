// Bounded in-memory per-device field ordering and note-merge logic for PUT /api/tasks/:id/days/:day.
import { mergeDiaryText } from '../diary/store';
import type { Db } from '../store/db';
import type { TaskDifficulty } from './days';

const NOTE_LIMIT = 1000;
const MAX_DAYS = 5_000;
const MAX_WRITERS = 32;

type SimpleField = 'done' | 'minutes' | 'difficulty';
type FieldKey = SimpleField | 'note';
type DayFields = { done?: boolean; minutes?: number | null; difficulty?: TaskDifficulty | null; note?: string };
export type DayWriteMeta = { writer?: string; seq?: number; baseNote?: string };
type Stamp = { writer: string; seq: number };
type DayState = { owners: Partial<Record<FieldKey, Stamp>>; seqs: Map<string, Partial<Record<FieldKey, number>>> };

const dbStates = new WeakMap<Db, Map<string, DayState>>();
const stateMap = (db: Db): Map<string, DayState> => {
  const existing = dbStates.get(db);
  if (existing) return existing;
  const fresh = new Map<string, DayState>();
  dbStates.set(db, fresh);
  return fresh;
};

const touchDay = (map: Map<string, DayState>, key: string): DayState => {
  const existing = map.get(key);
  if (existing) { map.delete(key); map.set(key, existing); return existing; }
  if (map.size >= MAX_DAYS) map.delete(map.keys().next().value!);
  const fresh: DayState = { owners: {}, seqs: new Map() };
  map.set(key, fresh);
  return fresh;
};

const touchWriter = (state: DayState, writer: string): Partial<Record<FieldKey, number>> => {
  const existing = state.seqs.get(writer);
  if (existing) { state.seqs.delete(writer); state.seqs.set(writer, existing); return existing; }
  if (state.seqs.size >= MAX_WRITERS) state.seqs.delete(state.seqs.keys().next().value!);
  const fresh: Partial<Record<FieldKey, number>> = {};
  state.seqs.set(writer, fresh);
  return fresh;
};

const isStale = (state: DayState, writer: string, seq: number, field: FieldKey): boolean => {
  const prev = state.seqs.get(writer)?.[field];
  return prev !== undefined && seq <= prev;
};

type Planned =
  | { ok: false; code: 'too_long'; note: string }
  | { ok: true; applied: DayFields; noteMerged: boolean; changed: boolean; commit: () => void };

const planNote = (
  state: DayState, existingNote: string, incoming: string, meta: DayWriteMeta,
): { ok: false; code: 'too_long'; note: string } | { ok: true; note: string; merged: boolean; clearOwner: boolean } => {
  const sameOwner = Boolean(meta.writer && state.owners.note?.writer === meta.writer);
  if (!meta.writer || meta.baseNote === undefined || meta.baseNote === existingNote || sameOwner || incoming === existingNote) {
    return { ok: true, note: incoming, merged: false, clearOwner: false };
  }
  const merged = mergeDiaryText(existingNote, incoming);
  if (merged.length > NOTE_LIMIT) return { ok: false, code: 'too_long', note: existingNote };
  return { ok: true, note: merged, merged: merged !== incoming, clearOwner: true };
};

const simpleFields: readonly SimpleField[] = ['done', 'minutes', 'difficulty'];

const collectSimple = (state: DayState, patch: DayFields, writer?: string, seq?: number): { applied: DayFields; kept: SimpleField[] } => {
  const kept = simpleFields.filter((f) => patch[f] !== undefined && !(writer && seq !== undefined && isStale(state, writer, seq, f)));
  const applied = Object.fromEntries(kept.map((f) => [f, patch[f]])) as DayFields;
  return { applied, kept };
};

const commitFields = (state: DayState, kept: readonly SimpleField[], notePlan: { clearOwner: boolean } | undefined, meta: DayWriteMeta) => {
  const stamp = meta.writer && meta.seq !== undefined ? { writer: meta.writer, seq: meta.seq } : undefined;
  const seqs = stamp ? touchWriter(state, stamp.writer) : undefined;
  kept.forEach((f) => {
    if (stamp && seqs) { state.owners[f] = stamp; seqs[f] = stamp.seq; }
    else delete state.owners[f];
  });
  if (!notePlan) return;
  if (notePlan.clearOwner || !stamp) delete state.owners.note;
  else state.owners.note = stamp;
  if (stamp && seqs) seqs.note = stamp.seq;
};

export const planDayWrite = (
  db: Db, id: string, day: string, existingNote: string, patch: DayFields, meta: DayWriteMeta,
): Planned => {
  const map = stateMap(db);
  const key = `${id}:${day}`;
  const state = map.get(key) ?? { owners: {}, seqs: new Map() };
  const { applied, kept } = collectSimple(state, patch, meta.writer, meta.seq);
  const checkNote = patch.note !== undefined && !(meta.writer && meta.seq !== undefined && isStale(state, meta.writer, meta.seq, 'note'));
  const notePlan = checkNote ? planNote(state, existingNote, patch.note!, meta) : undefined;
  if (notePlan && !notePlan.ok) return notePlan;
  if (notePlan) applied.note = notePlan.note;
  const changed = kept.length > 0 || Boolean(notePlan);
  return {
    ok: true, applied, noteMerged: Boolean(notePlan?.merged), changed,
    commit: () => { if (changed) commitFields(touchDay(map, key), kept, notePlan, meta); },
  };
};
