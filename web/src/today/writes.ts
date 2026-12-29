import { competingFields, uncovered, unsentFields, type Flight, type Result } from './flight';
import { putDay, TaskRequestError, type Patch, type Task } from './api';
import { acknowledge, begin, edit, entryFor, failed, flush, hold, parkComposition, preserveNoteForComposition, typeMinutes, type Entry, type TextField } from './saving';

export type Entries = Readonly<Record<string, Entry>>;
type Writer = {
  entries: () => Entries;
  blocked: (id: string) => boolean;
  change: (key: string, entry: Entry, started?: boolean) => void;
  settled: (key: string, entry: Entry, task?: Task) => void;
  put: typeof putDay;
  flights: Map<string, Flight>;
  timers: Map<string, ReturnType<typeof setTimeout>>;
};

export const taskKey = (day: string, id: string) => `${day}/${id}`;

const finish = (writer: Writer, key: string, entry: Entry, task?: Task, code = 0) => {
  const next = task ? acknowledge(entry, task) : failed(entry, code);
  writer.settled(key, next, task);
  if (task) send(writer, key, next);
};

const write = (writer: Writer, key: string, entry: Entry, patch: Patch) =>
  writer.put(entry.base.id, entry.day, patch).then(
    (task) => received(writer, key, { patch, task }),
    (error: unknown) => received(writer, key, { patch, code: error instanceof TaskRequestError ? error.status : 0 }),
  );

function received(writer: Writer, key: string, result: Result) {
  const flight = writer.flights.get(key)!;
  flight.results.set(result.patch, result);
  if (flight.results.size !== flight.patches.length) return;
  writer.flights.delete(key);
  const entry = writer.entries()[key]!;
  const ordered = flight.patches.map((patch) => flight.results.get(patch)!);
  const failure = ordered.findLast((part) => 'code' in part && uncovered(part.patch, ordered.slice(ordered.indexOf(part) + 1)));
  if (failure && 'code' in failure) { finish(writer, key, entry, undefined, failure.code); return; }
  const last = ordered.findLast((part) => 'task' in part);
  if (!last || !('task' in last)) return;
  const repair = competingFields(flight.patches, entry.sent ?? {});
  if (Object.keys(repair).length) { launch(writer, key, entry, repair); return; }
  finish(writer, key, entry, { ...last.task, ...entry.sent });
}

const launch = (writer: Writer, key: string, entry: Entry, patch: Patch) => {
  const previous = writer.flights.get(key);
  const flight = { patches: [...(previous?.patches ?? []), patch], results: previous?.results ?? new Map() };
  writer.flights.set(key, flight);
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
    closeEditors: () => flushHeld(true),
  };
};

export type WriteActions = ReturnType<typeof actionsFor>;
