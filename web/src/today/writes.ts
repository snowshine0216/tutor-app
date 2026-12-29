import { appendBatch, competingFields, settleBatch, uncovered, unsentFields, type BatchFlight, type Result } from './flight';
import { putDay, TaskRequestError, type Fields, type Patch, type Task, type TaskPutReply } from './api';
import { applyNoteMerges } from './note-merge';
import { forgetDefiniteNotes, rememberOwnNote, settleOwnNotes, takeOwnNotes } from './own-notes';
import { acknowledge, begin, clearFailedForParent, edit, entryFor, failed, flush, hold, parkComposition, preserveNoteForComposition, typeMinutes, type Entry, type TextField } from './saving';
import { newClientUuid, type MetaProvider } from './write-meta';

export type Entries = Readonly<Record<string, Entry>>;
type Writer = {
  entries: () => Entries; blocked: (id: string) => boolean;
  change: (key: string, entry: Entry, started?: boolean) => void;
  settled: (key: string, entry: Entry, task?: TaskPutReply) => void;
  onUserAction?: () => void;
  put: typeof putDay; makeMeta?: MetaProvider;
  flights: Map<string, BatchFlight<Patch, Result>>; timers: Map<string, ReturnType<typeof setTimeout>>;
  gen: number; lastGen: Map<string, number>; ownNotes: Map<string, string[]>;
  rotated?: { writer: string; seq: number };
};

export const taskKey = (day: string, id: string) => `${day}/${id}`;

const nextMeta = (writer: Writer, baseNote?: string) => {
  if (!writer.rotated) return writer.makeMeta!(baseNote);
  writer.rotated.seq += 1;
  return { writer: writer.rotated.writer, seq: writer.rotated.seq, ...(baseNote !== undefined ? { baseNote } : {}) };
};

const rotateWriter = (writer: Writer) => {
  if (writer.makeMeta?.rotate) { writer.makeMeta.rotate(); writer.rotated = undefined; return; }
  writer.rotated = { writer: newClientUuid(), seq: 0 };
};

const freshStale = (writer: Writer, key: string, ordered: readonly Result[]): (keyof Fields)[] => {
  const out = new Set<keyof Fields>();
  ordered.forEach((part) => {
    if (!('task' in part) || !part.task.stale?.length || part.gen === undefined) return;
    part.task.stale.forEach((f) => {
      if (part.gen === writer.lastGen.get(`${key}:${f}`) && part.task[f] !== part.patch[f]) out.add(f);
    });
  });
  return [...out];
};

const finish = (
  writer: Writer, key: string, entry: Entry, task?: TaskPutReply, code = 0, errorCode?: string, note?: string,
  staleFields: readonly (keyof Fields)[] = [], ordered: readonly Result[] = [],
) => {
  const next = task ? acknowledge(entry, task, staleFields) : failed(entry, code, errorCode, note);
  if (task) settleOwnNotes(writer.ownNotes, key, ordered, next.base.note === task.note, staleFields.includes('note'), next.pending.note !== undefined);
  writer.settled(key, next, task);
  if (task) send(writer, key, next);
};

const noteMetaFor = (writer: Writer, key: string, entry: Entry, patch: Patch) => {
  if (patch.note === undefined) return nextMeta(writer);
  const baseNote = entry.base.note ?? '';
  const ownNotes = takeOwnNotes(writer.ownNotes, key, baseNote);
  rememberOwnNote(writer.ownNotes, key, patch.note);
  const base = nextMeta(writer, baseNote);
  return ownNotes.length ? { ...base, ownNotes } : base;
};

const write = (writer: Writer, key: string, entry: Entry, patch: Patch) => {
  const gen = (writer.gen += 1);
  Object.keys(patch).forEach((f) => writer.lastGen.set(`${key}:${f}`, gen));
  const req = writer.makeMeta
    ? writer.put(entry.base.id, entry.day, patch, noteMetaFor(writer, key, entry, patch))
    : writer.put(entry.base.id, entry.day, patch);
  return req.then(
    (task) => received(writer, key, { patch, task, gen }),
    (error: unknown) => received(writer, key, error instanceof TaskRequestError
      ? { patch, code: error.status, errorCode: error.code, note: error.note }
      : { patch, code: 0 }),
  );
};

const mergedResultTask = (ordered: readonly Result[], last: TaskPutReply, entry: Entry, versioned: boolean): TaskPutReply => {
  const mergedReply = ordered.findLast((part): part is { patch: Patch; task: TaskPutReply } => 'task' in part && Boolean(part.task.noteMerged))?.task;
  const lastNote = ordered.findLast((part): part is { patch: Patch; task: TaskPutReply } =>
    'task' in part && part.patch.note !== undefined && !part.task.stale?.includes('note'))?.task;
  const withNote = lastNote ? { ...last, note: lastNote.note } : last;
  if (versioned || mergedReply) return { ...withNote, ...(mergedReply ? { noteMerged: true, noteOther: mergedReply.noteOther } : {}) };
  return { ...withNote, ...entry.sent };
};

function received(writer: Writer, key: string, result: Result) {
  const flight = writer.flights.get(key)!;
  const ordered = settleBatch(flight, result.patch, result);
  if (!ordered) return;
  writer.flights.delete(key);
  const entry = writer.entries()[key]!;
  const failure = ordered.findLast((part) => 'code' in part && (part.errorCode === 'too_long' || uncovered(part.patch, ordered.slice(ordered.indexOf(part) + 1))));
  if (failure && 'code' in failure) {
    forgetDefiniteNotes(writer.ownNotes, key, ordered);
    finish(writer, key, entry, undefined, failure.code, failure.errorCode, failure.note); return;
  }
  const last = ordered.findLast((part) => 'task' in part);
  if (!last || !('task' in last)) return;
  const repair = writer.makeMeta ? {} : competingFields(flight.items, entry.sent ?? {});
  if (Object.keys(repair).length) { launch(writer, key, entry, repair); return; }
  const staleFields = writer.makeMeta ? freshStale(writer, key, ordered) : [];
  if (staleFields.length) rotateWriter(writer);
  finish(writer, key, entry, mergedResultTask(ordered, last.task, entry, Boolean(writer.makeMeta)), 0, undefined, undefined, staleFields, ordered);
}

const launch = (writer: Writer, key: string, entry: Entry, patch: Patch) => {
  writer.flights.set(key, appendBatch(writer.flights.get(key), patch));
  void write(writer, key, entry, patch);
};

function send(writer: Writer, key: string, entry: Entry, suspend = false) {
  const ready = suspend && entry.sent ? begin({ ...entry, sent: undefined }) : begin(entry);
  const patch = ready.sent && ready !== entry ? unsentFields(ready.sent, entry.sent) : {};
  if (!Object.keys(patch).length) { writer.change(key, entry); return; }
  const next = { ...ready, sent: { ...entry.sent, ...patch } };
  writer.change(key, next, true);
  launch(writer, key, next, patch);
}

const cancel = (writer: Writer, key: string, field: TextField) => {
  const timer = key + '/' + field;
  clearTimeout(writer.timers.get(timer));
  writer.timers.delete(timer);
};

const flushKey = (writer: Writer, key: string, entry: Entry, field?: TextField, retry = false, suspend = false) => {
  if (field !== 'minutes') cancel(writer, key, 'note');
  if (field !== 'note') cancel(writer, key, 'minutes');
  send(writer, key, flush(entry, field, retry), suspend);
};

const schedule = (writer: Writer, key: string, field: TextField) => {
  const timer = key + '/' + field;
  writer.timers.set(timer, setTimeout(() => flushKey(writer, key, writer.entries()[key]!, field), 600));
};

const type = (writer: Writer, key: string, current: Entry, field: TextField, value: string, composing: boolean) => {
  if (!composing) cancel(writer, key, field);
  if (current.held[field] === 'composition-preset') { if (!composing) flushKey(writer, key, hold(current, field), field); return; }
  const mode = current.held[field] === 'composition-flush' ? 'composition-flush' : 'composition';
  const rawNext = field === 'minutes' ? typeMinutes(composing ? hold(current, field, mode) : current, value, composing) : edit(current, { note: value }, composing ? mode : 'typing');
  const next = !composing && field === 'note' && rawNext.pendingMerges?.length ? applyNoteMerges(rawNext) : rawNext;
  if (composing || next.status === 'too_long') { writer.change(key, next); return; }
  if (current.held[field] === 'composition-flush') { flushKey(writer, key, next, field); return; }
  send(writer, key, next);
  if (next.held[field] === 'typing') schedule(writer, key, field);
};

const set = (writer: Writer, key: string, entry: Entry, patch: Patch) => {
  if (patch.minutes === undefined) { send(writer, key, edit(entry, patch)); return; }
  cancel(writer, key, 'minutes');
  const mode = entry.held.minutes?.startsWith('composition') ? 'composition-preset' : undefined;
  send(writer, key, { ...edit(entry, patch, mode), rawMinutes: undefined });
};

const actionsFor = (writer: Writer, day: string, task: Task) => {
  const key = taskKey(day, task.id);
  const current = () => writer.entries()[key] ?? entryFor(day, task);
  const blocked = () => writer.blocked(task.id);
  const compose = (field: TextField) => { if (!blocked()) { writer.onUserAction?.(); writer.change(key, preserveNoteForComposition(current(), field)); } };
  return {
    set: (patch: Patch) => { if (!blocked()) { writer.onUserAction?.(); set(writer, key, current(), patch); } },
    type: (field: TextField, value: string, composing = false) => { if (!blocked()) { writer.onUserAction?.(); type(writer, key, current(), field, value, composing); } },
    compose,
    flush: (field?: TextField) => flushKey(writer, key, current(), field),
    close: () => flushKey(writer, key, parkComposition(current())),
    retry: () => { writer.onUserAction?.(); flushKey(writer, key, current(), undefined, true); },
  };
};

const retryFailedKeys = (writer: Writer, keys: ReadonlySet<string>) => keys.forEach((key) => {
  const entry = writer.entries()[key];
  if (!entry || entry.status !== 'failed') return;
  cancel(writer, key, 'note');
  cancel(writer, key, 'minutes');
  send(writer, key, clearFailedForParent(entry));
});

export const createWrites = (access: Omit<Writer, 'timers' | 'flights' | 'gen' | 'lastGen' | 'ownNotes' | 'rotated'>) => {
  const writer: Writer = { ...access, timers: new Map(), flights: new Map(), gen: 0, lastGen: new Map(), ownNotes: new Map() };
  const flushHeld = (closing: boolean, suspend = false) => Object.entries(writer.entries())
    .filter(([, entry]) => suspend || entry.held.note || entry.held.minutes)
    .forEach(([key, entry]) => flushKey(writer, key, closing ? parkComposition(entry) : entry, undefined, false, suspend));
  return {
    actions: (day: string, task: Task) => actionsFor(writer, day, task),
    flushAll: () => flushHeld(false),
    suspend: () => flushHeld(false, true),
    flushTask: (id: string) => Object.entries(writer.entries())
      .filter(([, entry]) => entry.base.id === id && entry.status !== 'gone')
      .forEach(([key, entry]) => flushKey(writer, key, entry)),
    retryFailedTask: (keys: ReadonlySet<string>) => retryFailedKeys(writer, keys),
    closeEditors: () => flushHeld(true),
  };
};

export type WriteActions = ReturnType<typeof actionsFor>;
