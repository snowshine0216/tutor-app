import { NOTE_LIMIT } from '../diary/logic';
import type { Result } from './flight';

const MAX_OWN_NOTES = 5;

const removeValues = (map: Map<string, string[]>, key: string, values: ReadonlySet<string>): void => {
  if (!values.size) return;
  const next = (map.get(key) ?? []).filter((t) => !values.has(t));
  if (next.length) map.set(key, next);
  else map.delete(key);
};

export const takeOwnNotes = (map: Map<string, string[]>, key: string, baseNote: string): string[] =>
  (map.get(key) ?? []).filter((t) => t !== baseNote && t.length <= NOTE_LIMIT).slice(-MAX_OWN_NOTES);

export const rememberOwnNote = (map: Map<string, string[]>, key: string, note: string): void => {
  if (!note || note.length > NOTE_LIMIT) return;
  const prev = (map.get(key) ?? []).filter((t) => t !== note);
  map.set(key, [...prev, note].slice(-MAX_OWN_NOTES));
};

export const forgetDefiniteNotes = (map: Map<string, string[]>, key: string, ordered: readonly Result[]): void => {
  const drop = new Set<string>();
  ordered.forEach((part) => {
    if ('code' in part && (part.code === 404 || part.code === 409) && part.patch.note !== undefined) drop.add(part.patch.note);
  });
  removeValues(map, key, drop);
};

export const settleOwnNotes = (
  map: Map<string, string[]>, key: string, ordered: readonly Result[],
  baseAdvancedToServer: boolean, staleNote: boolean, hasPendingNote: boolean,
): void => {
  const hasNote = ordered.some((part) => part.patch.note !== undefined);
  if (baseAdvancedToServer && !staleNote && (hasNote || !hasPendingNote)) {
    map.delete(key);
    return;
  }
  const drop = new Set<string>();
  ordered.forEach((part) => {
    if (part.patch.note === undefined) return;
    if ('code' in part && (part.code === 404 || part.code === 409)) drop.add(part.patch.note);
    if ('task' in part && (part.task.stale?.includes('note') || part.task.noteMerged)) drop.add(part.patch.note);
  });
  removeValues(map, key, drop);
};
