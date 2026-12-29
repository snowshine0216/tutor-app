import { getWeek, putDay, type Patch, type Task, type Week } from './api';
import { addDays, localDay, mondayOf } from './days';
import { hasPending, weekDisposition, type Entry } from './saving';
import { createNoticeActions, goneRecordFor, upsertGoneRecord, type GoneRecord, type ParentNotice } from './unsaved';
import { createWrites, taskKey, type Entries } from './writes';

export type Load = 'loading' | 'ready' | 'failed';
type WeekState = { load: Load; data?: Week; overlapsSave?: boolean };
export type TodaySnapshot = {
  day: string; today: string; entries: Entries; weeks: Readonly<Record<string, WeekState>>;
  epoch: number; visible: boolean; autoDay?: number; goneNotice?: string; lockedIds?: ReadonlySet<string>;
  goneRecords?: readonly GoneRecord[]; parentNotices?: readonly ParentNotice[];
};
type Request = { epoch: number };

const stateBox = (day: string) => {
  const box: { state: TodaySnapshot } = { state: { day, today: day, entries: {}, weeks: {}, epoch: 0, visible: false } };
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<TodaySnapshot>) => {
    box.state = { ...box.state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  return { publish, subscribe, snapshot: () => box.state };
};

type Reader = ReturnType<typeof stateBox> & { get: typeof getWeek; requests: Map<string, Request> };

const updateWeek = (data: Week, day: string, task: Task, sent?: Patch): Week => ({
  days: data.days.map((row) => row.day !== day ? row : {
    ...row,
    tasks: row.tasks.map((old) => old.id === task.id ? (sent ? { ...old, ...sent } : task) : old),
  }),
});

const recoveredEntries = (entries: Entries, data: Week): Entries => {
  const present = new Set(data.days.flatMap(({ day, tasks }) => tasks.map(({ id }) => taskKey(day, id))));
  return Object.fromEntries(Object.entries(entries).flatMap(([key, entry]): [string, Entry][] => {
    if (!present.has(key)) return [[key, entry]];
    if (entry.status === 'gone') return [];
    return [[key, entry.status === 'gone-note' ? { ...entry, status: 'failed' } : entry]];
  }));
};

const wanted = (state: TodaySnapshot) =>
  state.visible ? new Set([mondayOf(state.day), mondayOf(state.today)]) : new Set<string>();

const overlapsSave = (entries: Entries, week: string) =>
  Object.values(entries).some((entry) => entry.sent && mondayOf(entry.day) === week);

function complete(reader: Reader, week: string, request: Request, data?: Week) {
  const state = reader.snapshot();
  const disposition = weekDisposition(request, reader.requests.get(week), state.epoch);
  if (disposition === 'ignore') return;
  if (disposition === 'reload') { load(reader, week); return; }
  reader.requests.delete(week);
  const result: WeekState = data
    ? { load: 'ready', data, overlapsSave: overlapsSave(state.entries, week) }
    : { ...state.weeks[week], load: 'failed' };
  reader.publish({
    weeks: { ...state.weeks, [week]: result },
    entries: data ? recoveredEntries(state.entries, data) : state.entries,
  });
}

function load(reader: Reader, week: string) {
  const { epoch, weeks } = reader.snapshot();
  const request = { epoch };
  reader.requests.set(week, request);
  reader.publish({ weeks: { ...weeks, [week]: { ...weeks[week], load: 'loading' } } });
  void reader.get(week, addDays(week, 6)).then(
    (data) => complete(reader, week, request, data),
    () => complete(reader, week, request),
  );
}

const reconcile = (reader: Reader, refresh: ReadonlySet<string>) => {
  const state = reader.snapshot();
  const active = wanted(state);
  reader.requests.forEach((_request, week) => { if (!active.has(week)) reader.requests.delete(week); });
  active.forEach((week) => {
    const loadState = state.weeks[week]?.load;
    if (refresh.has(week) || (!loadState || loadState === 'loading') && !reader.requests.has(week)) load(reader, week);
  });
};

const change = (reader: Reader, key: string, entry: Entry, started = false) => {
  const { entries, epoch } = reader.snapshot();
  if (entries[key] !== entry) reader.publish({ entries: { ...entries, [key]: entry }, epoch: epoch + Number(started) });
};

const settled = (reader: Reader, key: string, entry: Entry, task?: Task) => {
  const state = reader.snapshot();
  const week = mondayOf(entry.day);
  const view = state.weeks[week];
  const sent = view?.overlapsSave ? state.entries[key]?.sent : undefined;
  const weeks = task && view?.data
    ? { ...state.weeks, [week]: { ...view, data: updateWeek(view.data, entry.day, task, sent) } }
    : state.weeks;
  const goneNotice = entry.status === 'gone' && state.visible && state.day === entry.day ? state.day : state.goneNotice;
  const goneRecords = upsertGoneRecord(state.goneRecords ?? [], goneRecordFor(state.entries[key], entry, state.visible, state.day));
  reader.publish({ entries: { ...state.entries, [key]: entry }, weeks, goneNotice, goneRecords, epoch: state.epoch + 1 });
  if (!wanted(state).has(week)) return;
  if (entry.status === 'gone' || (view?.overlapsSave && !reader.requests.has(week))) load(reader, week);
};

const show = (reader: Reader, today: string) => {
  const state = reader.snapshot();
  const followsToday = state.day === state.today && !Object.values(state.entries).some(hasPending);
  const day = followsToday ? today : state.day;
  const autoDay = day === state.day ? state.autoDay : (state.autoDay ?? 0) + 1;
  reader.publish({ visible: true, today, day, autoDay, goneNotice: day === state.day ? state.goneNotice : undefined });
  reconcile(reader, wanted(reader.snapshot()));
};

const select = (reader: Reader, closeEditors: () => void, day: string) => {
  const previous = reader.snapshot().day;
  if (day === previous) return;
  closeEditors();
  reader.publish({ day, goneNotice: undefined });
  const before = mondayOf(previous);
  const after = mondayOf(day);
  const refresh = before === after ? [] : [after, ...(reader.requests.has(before) ? [before] : [])];
  reconcile(reader, new Set(refresh));
};

const nextChange = (box: ReturnType<typeof stateBox>) => new Promise<void>((resolve) => {
  const release = box.subscribe(() => { release(); resolve(); });
});

const cannotEdit = (entry: Entry, watched: ReadonlySet<string>) =>
  entry.status === 'failed' || hasPending(entry) || (entry.status === 'gone' && watched.has(entry.day));

const waitForTask = async (
  box: ReturnType<typeof stateBox>, flushTask: () => void, id: string, watched = new Set([box.snapshot().day]),
): Promise<boolean> => {
  flushTask();
  const entries = Object.values(box.snapshot().entries).filter((entry) => entry.base.id === id);
  const sending = entries.filter((entry) => entry.sent);
  if (!sending.length) return !entries.some((entry) => cannotEdit(entry, watched));
  await nextChange(box);
  return waitForTask(box, flushTask, id, new Set([...watched, ...sending.map((entry) => entry.day)]));
};

type AffectedTask = { id: string; day: string; scope: 'day' | 'onward' };

const withoutTask = (data: Week, affected: AffectedTask): Week => ({
  days: data.days.map((row) => {
    const changed = affected.scope === 'day' ? row.day === affected.day : row.day >= affected.day;
    return changed ? { ...row, tasks: row.tasks.filter((task) => task.id !== affected.id) } : row;
  }),
});

const refresh = (reader: Reader, affected?: AffectedTask) => {
  const state = reader.snapshot();
  const weeks = affected ? Object.fromEntries(Object.entries(state.weeks).map(([day, week]) =>
    [day, week.data ? { ...week, data: withoutTask(week.data, affected) } : week],
  )) : state.weeks;
  reader.publish({ epoch: state.epoch + 1, weeks });
  reconcile(reader, wanted(reader.snapshot()));
};

const lockTask = (reader: Reader, id: string) => {
  const locked = reader.snapshot().lockedIds;
  if (locked?.has(id)) return undefined;
  reader.publish({ lockedIds: new Set([...(locked ?? []), id]) });
  return () => reader.publish({ lockedIds: new Set([...(reader.snapshot().lockedIds ?? [])].filter((key) => key !== id)) });
};

const writerFor = (reader: Reader, put: typeof putDay) => createWrites({
  put, entries: () => reader.snapshot().entries,
  blocked: (id) => reader.snapshot().lockedIds?.has(id) === true,
  change: (key, entry, started) => change(reader, key, entry, started),
  settled: (key, entry, task) => settled(reader, key, entry, task),
});

export const createTodayStore = (api = { get: getWeek, put: putDay }, first = localDay(new Date())) => {
  const box = stateBox(first);
  const reader: Reader = { ...box, get: api.get, requests: new Map() };
  const writes = writerFor(reader, api.put);
  return {
    ...writes, ...createNoticeActions(box), refresh: (affected?: AffectedTask) => refresh(reader, affected), subscribe: box.subscribe, snapshot: box.snapshot,
    show: (today: string) => show(reader, today),
    select: (day: string) => select(reader, writes.closeEditors, day),
    leave: () => { box.publish({ visible: false, goneNotice: undefined }); reader.requests.clear(); writes.closeEditors(); },
    suspend: () => { if (box.snapshot().visible) box.publish({ visible: false }); writes.suspend(); },
    retryLoad: () => load(reader, mondayOf(box.snapshot().day)),
    lockTask: (id: string) => lockTask(reader, id),
    waitForTask: (id: string) => waitForTask(box, () => writes.flushTask(id), id),
  };
};
