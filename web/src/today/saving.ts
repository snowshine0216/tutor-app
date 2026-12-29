import type { Fields, Patch, Task, TaskPutReply } from './api';
import { acknowledgeNote, applyNoteMerges, type PendingNoteMerge } from './note-merge';

export type TextField = 'minutes' | 'note';
type Hold = 'typing' | 'composition' | 'composition-flush' | 'composition-preset' | 'draft';
type SaveStatus = 'idle' | 'saved' | 'failed' | 'too_long' | 'gone' | 'gone-note';
export type Entry = {
  day: string;
  base: Task;
  pending: Patch;
  held: Partial<Record<TextField, Hold>>;
  committedNote?: { value: string; ready?: boolean };
  sent?: Patch;
  rawMinutes?: string;
  status: SaveStatus;
  mergedNotice?: boolean;
  tooLongOther?: string;
  pendingMerges?: readonly PendingNoteMerge[];
};

const fields = (patch: Patch) => Object.keys(patch) as (keyof Fields)[];
const textFields = ['note', 'minutes'] as const;
const terminal = (entry: Entry) => entry.status === 'gone' || entry.status === 'gone-note';
const isComposing = (mode: Hold | undefined) => Boolean(mode?.startsWith('composition'));
const noteCommittedUnsent = (entry: Entry) =>
  entry.committedNote !== undefined && entry.committedNote.value !== entry.base.note;
const noteCommittedReady = (entry: Entry) =>
  entry.committedNote?.ready === true && entry.committedNote.value !== entry.base.note;

export const entryFor = (day: string, base: Task): Entry => ({
  day, base, pending: {}, held: {}, status: 'idle',
});
export const overlay = (entry: Entry, base = entry.base): Task => ({ ...base, ...entry.pending });
export const hasPending = (entry: Entry) => fields(entry.pending).length > 0;

export const minutesValue = (raw: string): number | null | undefined => {
  if (raw === '') return null;
  if (/[^0-9]/.test(raw)) return undefined;
  const value = Number(raw);
  return value >= 1 && value <= 600 ? value : undefined;
};

export const hasUnsavableMinutes = (entry?: Entry): boolean =>
  Boolean(entry && entry.rawMinutes !== undefined && minutesValue(entry.rawMinutes) === undefined);

export const hasInvalidMinutes = (entry?: Entry): boolean =>
  hasUnsavableMinutes(entry) && !isComposing(entry?.held.minutes);

export const hasParkedDraft = (entry?: Entry): boolean => {
  if (!entry) return false;
  const noteDraft = entry.held.note === 'draft' && entry.pending.note !== undefined && entry.pending.note !== entry.base.note;
  const parsed = entry.rawMinutes !== undefined ? minutesValue(entry.rawMinutes) : undefined;
  const minutesDraft = entry.held.minutes === 'draft' && parsed !== undefined && parsed !== entry.base.minutes;
  return noteDraft || minutesDraft;
};

export const isUnsaved = (entry?: Entry): boolean =>
  Boolean(entry && (entry.status === 'failed' || entry.status === 'too_long' || hasParkedDraft(entry)));
export const hasSaveableChanges = (entry: Entry) => fields(entry.pending).some((key) => {
  if (key === 'note') return isComposing(entry.held.note) || entry.held.note === 'draft' ? noteCommittedUnsent(entry) : true;
  if (key === 'minutes') return entry.held.minutes !== 'draft' && !isComposing(entry.held.minutes);
  return true;
});
const keepFields = (patch: Patch, keep: (field: keyof Fields) => boolean): Patch =>
  Object.fromEntries(fields(patch).filter(keep).map((field) => [field, patch[field]]));
export const hold = (entry: Entry, field: TextField, mode?: Hold): Entry =>
  ({ ...entry, held: { ...entry.held, [field]: mode } });
export const parkComposition = (entry: Entry): Entry =>
  textFields.reduce((next, field) => {
    const mode = entry.held[field];
    if (mode === 'composition-preset') return hold(next, field);
    return isComposing(mode) ? hold(next, field, 'draft') : next;
  }, entry);

const release = (mode: Hold | undefined, retry: boolean) => {
  if (retry && mode === 'draft') return undefined;
  return mode === 'composition' ? 'composition-flush' : mode === 'typing' ? undefined : mode;
};

const releaseMinutesDraft = (entry: Entry, field: TextField | undefined, retry: boolean): Entry => {
  if (!retry || (field && field !== 'minutes') || entry.held.minutes !== 'draft' || entry.rawMinutes === undefined) return entry;
  const value = minutesValue(entry.rawMinutes);
  return value === undefined ? entry : { ...entry, pending: { ...entry.pending, minutes: value } };
};

const readyEntry = (entry: Entry, field?: TextField) => {
  const readyNote = (!field || field === 'note') && entry.committedNote && !entry.committedNote.ready
    ? { ...entry.committedNote, ready: true } : entry.committedNote;
  return readyNote !== entry.committedNote ? { ...entry, committedNote: readyNote } : entry;
};

export const clearFailedForParent = (entry: Entry): Entry =>
  entry.status !== 'failed' ? entry : { ...readyEntry(entry), status: 'idle' };

export const flush = (entry: Entry, field?: TextField, retry = false): Entry => {
  if (terminal(entry) || entry.status === 'too_long') return entry;
  const status = retry && entry.status === 'failed' ? 'idle' : entry.status;
  const base = releaseMinutesDraft(entry, field, retry);
  const readied = readyEntry(base, field);
  const changed = readied !== base || status !== entry.status || base !== entry
    || textFields.some((key) => (!field || key === field) && release(base.held[key], retry) !== base.held[key]);
  if (!changed && !entry.pendingMerges?.length) return entry;
  const held = textFields.reduce((next, key) => ({
    ...next, [key]: !field || key === field ? release(base.held[key], retry) : base.held[key],
  }), base.held);
  const next: Entry = { ...readied, held, status };
  return retry && next.pendingMerges?.length ? applyNoteMerges(next) : next;
};

export const preserveNoteForComposition = (entry: Entry, field: TextField): Entry => {
  if (field !== 'note' || entry.held.note !== undefined || entry.pending.note === undefined || entry.committedNote) {
    return hold(entry, field, 'composition');
  }
  return { ...hold(entry, field, 'composition'), committedNote: { value: entry.pending.note, ready: true } };
};

const nextCommitted = (entry: Entry, patch: Patch, mode?: Hold) => {
  if (patch.note === undefined) return entry.committedNote;
  if (mode === 'typing') return { value: patch.note };
  if (isComposing(mode) && !entry.committedNote && entry.held.note === undefined && entry.pending.note !== undefined) {
    return { value: entry.pending.note, ready: true };
  }
  return mode === undefined ? undefined : entry.committedNote;
};

export const edit = (entry: Entry, patch: Patch, mode?: Hold): Entry => {
  const pending = { ...entry.pending, ...patch };
  if (entry.status === 'gone') return entry;
  if (entry.status === 'gone-note') return { ...entry, pending: { note: pending.note } };
  const keepFailed = entry.status === 'failed' && isComposing(mode);
  const tooLongOther = patch.note !== undefined && !isComposing(mode) ? undefined : entry.tooLongOther;
  const status = keepFailed ? 'failed' : (entry.status === 'too_long' && patch.note === undefined ? 'too_long' : 'idle');
  const next: Entry = { ...entry, pending, committedNote: nextCommitted(entry, patch, mode), status, tooLongOther };
  const held = textFields.reduce((acc, field) => patch[field] === undefined ? acc : hold(acc, field, mode), next);
  return entry.status === 'failed' && !keepFailed ? flush(held) : held;
};

const sendableValue = (entry: Entry, key: keyof Fields): [keyof Fields, Fields[keyof Fields]] | undefined => {
  if (key === 'note' && (isComposing(entry.held.note) || entry.held.note === 'draft')) {
    return noteCommittedReady(entry) ? ['note', entry.committedNote!.value] : undefined;
  }
  if (key === 'minutes' && (isComposing(entry.held.minutes) || entry.held.minutes === 'draft' || entry.held.minutes === 'typing')) {
    return undefined;
  }
  if (key === 'note' && entry.held.note === 'typing') return undefined;
  return [key, entry.pending[key] as Fields[keyof Fields]];
};

export const begin = (entry: Entry): Entry => {
  if (entry.sent || terminal(entry) || entry.status === 'failed' || entry.status === 'too_long') return entry;
  const pairs = fields(entry.pending).flatMap((key) => {
    const pair = sendableValue(entry, key);
    return pair ? [pair] : [];
  });
  const sent = Object.fromEntries(pairs) as Patch;
  return fields(sent).length ? { ...entry, sent, status: 'idle' } : entry;
};

export const acknowledge = (entry: Entry, base: TaskPutReply, staleFields: readonly (keyof Fields)[] = []): Entry => {
  const staleSet = new Set(staleFields);
  const pending = keepFields(entry.pending, (key) => entry.pending[key] !== entry.sent?.[key] || staleSet.has(key));
  const committedNote = entry.committedNote && !staleSet.has('note')
    && (entry.committedNote.value === entry.sent?.note || entry.committedNote.value === base.note)
    ? undefined : entry.committedNote;
  if (base.noteMerged) return acknowledgeNote({ ...entry, committedNote }, base);
  const keptBase = staleFields.reduce<TaskPutReply>(
    (acc, f) => ({ ...acc, [f]: entry.base[f] }),
    entry.pending.note !== undefined && entry.sent?.note === undefined ? { ...base, note: entry.base.note } : base,
  );
  const status = staleFields.length ? 'idle' : 'saved';
  return { ...entry, base: keptBase, pending, committedNote, sent: undefined, status, tooLongOther: undefined };
};

export const failed = (entry: Entry, code: number, errorCode?: string, serverNote?: string): Entry => {
  if (code === 409 && errorCode === 'too_long') {
    return { ...entry, sent: undefined, status: 'too_long', tooLongOther: serverNote ?? entry.base.note };
  }
  if (code !== 404 && code !== 409) return { ...entry, sent: undefined, status: 'failed' };
  const { note } = entry.pending;
  const parked = parkComposition(entry);
  return {
    ...entry, sent: undefined, held: note && parked.held.note ? { note: parked.held.note } : {},
    committedNote: note ? parked.committedNote : undefined, rawMinutes: undefined,
    pending: note ? { note } : {}, status: note ? 'gone-note' : 'gone',
  };
};

type WeekRequest = { epoch: number };
export const weekDisposition = (request: WeekRequest, active: WeekRequest | undefined, epoch: number) =>
  request !== active ? 'ignore' : request.epoch === epoch ? 'apply' : 'reload';

export const typeMinutes = (entry: Entry, raw: string, composing: boolean): Entry => {
  const value = composing ? undefined : minutesValue(raw);
  if (value !== undefined) return { ...edit(entry, { minutes: value }, 'typing'), rawMinutes: raw };
  const { minutes, ...other } = entry.pending;
  return { ...hold(entry, 'minutes', composing ? entry.held.minutes ?? 'composition' : undefined), pending: other, rawMinutes: raw };
};
