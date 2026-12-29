import { appendBatch, competingFields, settleBatch, uncovered, unsentFields, type BatchFlight, type Result } from './flight';
import { putDay, TaskRequestError, type Patch, type Task, type TaskPutReply } from './api';
import { applyNoteMerges } from './note-merge';
import { acknowledge, begin, clearFailedForParent, edit, entryFor, failed, flush, hold, parkComposition, preserveNoteForComposition, typeMinutes, type Entry, type TextField } from './saving';
import type { MetaProvider } from './write-meta';

export type Entries = Readonly<Record<string, Entry>>;
type Writer = {
  entries: () => Entries;
  blocked: (id: string) => boolean;
  change: (key: string, entry: Entry, started?: boolean) => void;
  settled: (key: string, entry: Entry, task?: TaskPutReply) => void;
  put: typeof putDay;
  makeMeta?: MetaProvider;
  flights: Map<string, BatchFlight<Patch, Result>>;
  timers: Map<string, ReturnType<typeof setTimeout>>;
};

export const taskKey = (day: string, id: string) => `${day}/${id}`;

const finish = (writer: Writer, key: string, entry: Entry, task?: TaskPutReply, code = 0, errorCode?: string, note?: string) => {
  const next = task ? acknowledge(entry, task) : failed(entry, code, errorCode, note);
  writer.settled(key, next, task);
  if (task) send(writer, key, next);
};

const write = (writer: Writer, key: string, entry: Entry, patch: Patch) => {
  const req = writer.makeMeta
    ? writer.put(entry.base.id, entry.day, patch, writer.makeMeta(patch.note !== undefined ? (entry.base.note ?? '') : undefined))
    : writer.put(entry.base.id, entry.day, patch);
  return req.then(
    (task) => received(writer, key, { patch, task }),
    (error: unknown) => received(writer, key, error instanceof TaskRequestError
      ? { patch, code: error.status, errorCode: error.code, note: error.note }
      : { patch, code: 0 }),
  );
};

const mergedResultTask = (ordered: readonly Result[], last: TaskPutReply, entry: Entry, versioned: boolean): TaskPutReply => {
  const anyMerged = ordered.some((part) => 'task' in part && part.task.noteMerged);
  if (versioned || anyMerged) return { ...last, ...(anyMerged ? { noteMerged: true } : {}) };
  return { ...last, ...entry.sent };
};

function received(writer: Writer, key: string, result: Result) {
  const flight = writer.flights.get(key)!;
  const ordered = settleBatch(flight, result.patch, result);
  if (!ordered) return;
  writer.flights.delete(key);
  const entry = writer.entries()[key]!;
  const failure = ordered.findLast((part) => 'code' in part && (part.errorCode === 'too_long' || uncovered(part.patch, ordered.slice(ordered.indexOf(part) + 1))));
  if (failure && 'code' in failure) { finish(writer, key, entry, undefined, failure.code, failure.errorCode, failure.note); return; }
  const last = ordered.findLast((part) => 'task' in part);
  if (!last || !('task' in last)) return;
  const repair = writer.makeMeta ? {} : competingFields(flight.items, entry.sent ?? {});
  if (Object.keys(repair).length) { launch(writer, key, entry, repair); return; }
  finish(writer, key, entry, mergedResultTask(ordered, last.task, entry, Boolean(writer.makeMeta)));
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
  if (current.held[field] === 'composition-preset') {
    if (!composing) flushKey(writer, key, hold(current, field), field);
    return;
  }
  const mode = current.held[field] === 'composition-flush' ? 'composition-flush' : 'composition';
  const rawNext = field === 'minutes'
    ? typeMinutes(composing ? hold(current, field, mode) : current, value, composing)
    : edit(current, { note: value }, composing ? mode : 'typing');
  const next = !composing && field === 'note' && rawNext.pendingMerges?.length ? applyNoteMerges(rawNext) : rawNext;
  if (composing) { writer.change(key, next); return; }
  if (next.status === 'too_long') { writer.change(key, next); return; }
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

const startComposition = (writer: Writer, key: string, entry: Entry, field: TextField, blocked: boolean) => {
  if (blocked) return;
  writer.change(key, preserveNoteForComposition(entry, field));
};

const actionsFor = (writer: Writer, day: string, task: Task) => {
  const key = taskKey(day, task.id);
  const current = () => writer.entries()[key] ?? entryFor(day, task);
  const blocked = () => writer.blocked(task.id);
  const compose = (field: TextField) => startComposition(writer, key, current(), field, blocked());
  return {
    set: (patch: Patch) => { if (!blocked()) set(writer, key, current(), patch); },
    type: (field: TextField, value: string, composing = false) => {
      if (!blocked()) type(writer, key, current(), field, value, composing);
    },
    compose,
    flush: (field?: TextField) => flushKey(writer, key, current(), field),
    close: () => flushKey(writer, key, parkComposition(current())),
    retry: () => flushKey(writer, key, current(), undefined, true),
  };
};

const retryFailedKeys = (writer: Writer, keys: ReadonlySet<string>) => keys.forEach((key) => {
  const entry = writer.entries()[key];
  if (!entry || entry.status !== 'failed') return;
  cancel(writer, key, 'note');
  cancel(writer, key, 'minutes');
  send(writer, key, clearFailedForParent(entry));
});

export const createWrites = (access: Omit<Writer, 'timers' | 'flights'>) => {
  const writer: Writer = { ...access, timers: new Map(), flights: new Map() };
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
