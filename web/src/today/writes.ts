import { putDay, TaskRequestError, type Patch, type Task } from './api';
import { acknowledge, begin, edit, entryFor, failed, flush, hold, parkComposition, typeMinutes, type Entry, type TextField } from './saving';

export type Entries = Readonly<Record<string, Entry>>;
type Writer = {
  entries: () => Entries;
  change: (key: string, entry: Entry, started?: boolean) => void;
  settled: (key: string, entry: Entry, task?: Task) => void;
  put: typeof putDay;
  timers: Map<string, ReturnType<typeof setTimeout>>;
};

export const taskKey = (day: string, id: string) => `${day}/${id}`;

const send = (writer: Writer, key: string, entry: Entry) => {
  const next = begin(entry);
  writer.change(key, next, next !== entry);
  if (next === entry || !next.sent) return;
  void writer.put(next.base.id, next.day, next.sent).then(
    (task) => {
      const saved = acknowledge(writer.entries()[key]!, task);
      writer.settled(key, saved, task);
      send(writer, key, saved);
    },
    (error: unknown) => {
      const code = error instanceof TaskRequestError ? error.status : 0;
      writer.settled(key, failed(writer.entries()[key]!, code));
    },
  );
};

const cancel = (writer: Writer, key: string, field: TextField) => {
  const timer = key + '/' + field;
  clearTimeout(writer.timers.get(timer));
  writer.timers.delete(timer);
};

const flushKey = (writer: Writer, key: string, entry: Entry, field?: TextField, retry = false) => {
  if (field !== 'minutes') cancel(writer, key, 'note');
  if (field !== 'note') cancel(writer, key, 'minutes');
  send(writer, key, flush(entry, field, retry));
};

const schedule = (writer: Writer, key: string, field: TextField) => {
  const timer = key + '/' + field;
  writer.timers.set(timer, setTimeout(() => flushKey(writer, key, writer.entries()[key]!, field), 600));
};

const type = (writer: Writer, key: string, current: Entry, field: TextField, value: string, composing: boolean) => {
  cancel(writer, key, field);
  if (current.held[field] === 'composition-preset') {
    if (!composing) flushKey(writer, key, hold(current, field), field);
    return;
  }
  const mode = current.held[field] === 'composition-flush' ? 'composition-flush' : 'composition';
  const next = field === 'minutes'
    ? typeMinutes(composing ? hold(current, field, mode) : current, value, composing)
    : edit(current, { note: value }, composing ? mode : 'typing');
  if (composing) { writer.change(key, next); return; }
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
  return {
    set: (patch: Patch) => set(writer, key, current(), patch),
    type: (field: TextField, value: string, composing = false) => type(writer, key, current(), field, value, composing),
    compose: (field: TextField) => {
      cancel(writer, key, field);
      writer.change(key, hold(current(), field, 'composition'));
    },
    flush: (field?: TextField) => flushKey(writer, key, current(), field),
    close: () => flushKey(writer, key, parkComposition(current())),
    retry: () => flushKey(writer, key, current(), undefined, true),
  };
};

export const createWrites = (access: Omit<Writer, 'timers'>) => {
  const writer: Writer = { ...access, timers: new Map() };
  const flushHeld = (closing: boolean) => Object.entries(writer.entries())
    .filter(([, entry]) => entry.held.note || entry.held.minutes)
    .forEach(([key, entry]) => flushKey(writer, key, closing ? parkComposition(entry) : entry));
  return {
    actions: (day: string, task: Task) => actionsFor(writer, day, task),
    flushAll: () => flushHeld(false),
    closeEditors: () => flushHeld(true),
  };
};

export type WriteActions = ReturnType<typeof actionsFor>;
