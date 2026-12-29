import { activeWeeks, bumpWeek, isAffectedWeek, markWeeksOld, weekEpochOf } from '../calendar/week-watch';
import { getWeek, putDay, type TaskPutReply, type Week } from './api';
import { addDays, localDay, mondayOf } from './days';
import { createPhotoActions, nextHeldPhotos, nextMessages, nextPhotoStates, type PhotoApi } from './photo-actions';
import { isPhotoBusy, withoutTaskPhoto, withTaskPhotos, type HeldPhoto, type TaskPhotoState } from './photo-state';
import { isDayShown, stateBox, updateWeek, withoutTask, withPhotoWeek, type AffectedTask, type Load, type TodaySnapshot, type WeekState } from './store-state';
import { hasPending, weekDisposition, type Entry } from './saving';
import { createNoticeActions, goneRecordFor, upsertGoneRecord } from './unsaved';
import { waitForTask } from './wait-task';
import { sessionWriteMeta, type MetaProvider } from './write-meta';
import { createWrites, taskKey, type Entries } from './writes';

export type { Load, TodaySnapshot };
type Request = { epoch: number; week: number };
type Reader = ReturnType<typeof stateBox> & { get: typeof getWeek; requests: Map<string, Request>; watched: Set<string>; weekEpochs: Map<string, number> };

const recoveredEntries = (entries: Entries, data: Week): Entries => {
  const present = new Set(data.days.flatMap(({ day, tasks }) => tasks.map(({ id }) => taskKey(day, id))));
  return Object.fromEntries(Object.entries(entries).flatMap(([key, entry]): [string, Entry][] => {
    if (!present.has(key)) return [[key, entry]];
    return entry.status === 'gone' ? [] : [[key, entry.status === 'gone-note' ? { ...entry, status: 'failed' } : entry]];
  }));
};
const wanted = (reader: Reader, state = reader.snapshot()) =>
  activeWeeks(state.visible, state.day, state.today, reader.watched);
const overlapsSave = (entries: Entries, week: string) =>
  Object.values(entries).some((entry) => entry.sent && mondayOf(entry.day) === week);

function complete(reader: Reader, week: string, request: Request, data?: Week) {
  const state = reader.snapshot();
  const disposition = weekDisposition(request, reader.requests.get(week), state.epoch);
  if (disposition === 'ignore') return;
  if (disposition === 'reload' || request.week !== weekEpochOf(reader.weekEpochs, week)) { load(reader, week); return; }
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
  const request = { epoch, week: weekEpochOf(reader.weekEpochs, week) };
  reader.requests.set(week, request);
  reader.publish({ weeks: { ...weeks, [week]: { ...weeks[week], load: 'loading' } } });
  void reader.get(week, addDays(week, 6)).then(
    (data) => complete(reader, week, request, data),
    () => complete(reader, week, request),
  );
}

const reconcile = (reader: Reader, refresh: ReadonlySet<string>) => {
  const state = reader.snapshot();
  const active = wanted(reader, state);
  reader.requests.forEach((_request, week) => { if (!active.has(week)) reader.requests.delete(week); });
  active.forEach((week) => {
    const loadState = state.weeks[week]?.load;
    if (refresh.has(week) || (!loadState || loadState === 'loading') && !reader.requests.has(week)) load(reader, week);
  });
};

const change = (reader: Reader, key: string, entry: Entry, started = false) => {
  const { entries } = reader.snapshot();
  if (started) bumpWeek(reader.weekEpochs, mondayOf(entry.day));
  if (entries[key] !== entry) reader.publish({ entries: { ...entries, [key]: entry } });
};

const settled = (reader: Reader, key: string, entry: Entry, task?: TaskPutReply) => {
  const state = reader.snapshot();
  const week = mondayOf(entry.day);
  const view = state.weeks[week];
  const rawSent = view?.overlapsSave ? state.entries[key]?.sent : undefined;
  const sent = task?.noteMerged && rawSent ? { ...rawSent, note: undefined } : rawSent;
  const cleanSent = sent ? Object.fromEntries(Object.entries(sent).filter(([, v]) => v !== undefined)) : undefined;
  const weeks = task && view?.data
    ? { ...state.weeks, [week]: { ...view, data: updateWeek(view.data, entry.day, task, cleanSent) } }
    : state.weeks;
  const goneNotice = entry.status === 'gone' && isDayShown(state, entry.day) ? state.day : state.goneNotice;
  const goneRecords = upsertGoneRecord(state.goneRecords ?? [], goneRecordFor(state.entries[key], entry, state.visible && state.dayShown !== false, state.day));
  bumpWeek(reader.weekEpochs, week);
  reader.publish({ entries: { ...state.entries, [key]: entry }, weeks, goneNotice, goneRecords });
  if (!wanted(reader, state).has(week)) return;
  if (entry.status === 'gone' || (view?.overlapsSave && !reader.requests.has(week))) load(reader, week);
};

const show = (reader: Reader, today: string) => {
  const state = reader.snapshot();
  const followsToday = state.day === state.today && !Object.values(state.entries).some(hasPending);
  const day = followsToday ? today : state.day;
  const autoDay = day === state.day ? state.autoDay : (state.autoDay ?? 0) + 1;
  const active = activeWeeks(true, day, today, reader.watched);
  const weeks = markWeeksOld(state.weeks, (week) => !active.has(week));
  reader.publish({ visible: true, today, day, autoDay, weeks, goneNotice: day === state.day ? state.goneNotice : undefined });
  reconcile(reader, active);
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

const refresh = (reader: Reader, affected?: AffectedTask) => {
  const state = reader.snapshot();
  const weeks = markWeeksOld(
    state.weeks,
    (week) => isAffectedWeek(week, affected),
    (_week, view) => (affected && view.data ? { ...view, data: withoutTask(view.data, affected) } : view),
  );
  reader.publish({ epoch: state.epoch + 1, weeks });
  reconcile(reader, wanted(reader));
};

const lockTask = (reader: Reader, id: string) => {
  const locked = reader.snapshot().lockedIds;
  if (locked?.has(id)) return undefined;
  reader.publish({ lockedIds: new Set([...(locked ?? []), id]) });
  return () => reader.publish({ lockedIds: new Set([...(reader.snapshot().lockedIds ?? [])].filter((key) => key !== id)) });
};

type Renamed = { oldId: string; newId: string; day: string; scope: 'day' | 'onward' };
const notifyRenamed = ({ publish, snapshot }: Reader, r: Renamed) =>
  publish({ lastRename: { ...r, seq: (snapshot().lastRename?.seq ?? 0) + 1 } });

const writerFor = (reader: Reader, put: typeof putDay, makeMeta?: MetaProvider) => createWrites({
  put, makeMeta, entries: () => reader.snapshot().entries,
  blocked: (id) => reader.snapshot().lockedIds?.has(id) === true,
  change: (key, entry, started) => change(reader, key, entry, started),
  settled: (key, entry, task) => settled(reader, key, entry, task),
});

const finishPhoto = (reader: Reader, key: string, day: string, map: (data: Week) => Week, reload: boolean, clearHeld = false) => {
  const state = reader.snapshot();
  const heldPhotos = clearHeld ? nextHeldPhotos(state.heldPhotos, key) : state.heldPhotos;
  bumpWeek(reader.weekEpochs, mondayOf(day));
  reader.publish({ weeks: withPhotoWeek(state, day, map), photos: nextPhotoStates(state.photos, key), heldPhotos });
  if (reload && wanted(reader, state).has(mondayOf(day))) load(reader, mondayOf(day));
};
const dismissHeldPhoto = (reader: Reader, key: string) => {
  const { photos, heldPhotos } = reader.snapshot();
  const op = photos?.[key];
  reader.publish({ heldPhotos: nextHeldPhotos(heldPhotos, key), photos: op?.lost && !isPhotoBusy(op) ? nextPhotoStates(photos, key) : photos });
};
const photoCallbacks = (reader: Reader, api: PhotoApi) => ({
  api, states: () => reader.snapshot().photos, held: () => reader.snapshot().heldPhotos,
  blocked: (id: string) => reader.snapshot().lockedIds?.has(id) === true,
  gone: (key: string) => ['gone', 'gone-note'].includes(reader.snapshot().entries[key]?.status ?? ''),
  set: (key: string, next?: TaskPhotoState) => reader.publish({ photos: nextPhotoStates(reader.snapshot().photos, key, next) }),
  setCheckMessage: (key: string, msg?: string) => reader.publish({ checkMessages: nextMessages(reader.snapshot().checkMessages, key, msg) }),
  settled: (key: string, day: string, id: string, photos: readonly { name: string; url: string }[], clearHeld: boolean) =>
    finishPhoto(reader, key, day, (d) => withTaskPhotos(d, day, id, photos), false, clearHeld),
  deleted: (key: string, day: string, id: string, name: string) => finishPhoto(reader, key, day, (d) => withoutTaskPhoto(d, day, id, name), true),
  failed: (key: string, day: string, failure: TaskPhotoState | undefined, reload: boolean, hold?: HeldPhoto) => {
    const state = reader.snapshot();
    if (reload) bumpWeek(reader.weekEpochs, mondayOf(day));
    reader.publish({ photos: nextPhotoStates(state.photos, key, failure), heldPhotos: hold ? nextHeldPhotos(state.heldPhotos, key, hold) : state.heldPhotos });
    if (reload && wanted(reader, state).has(mondayOf(day))) load(reader, mondayOf(day));
  },
  dismiss: (key: string) => dismissHeldPhoto(reader, key),
});

const photosFor = (reader: Reader, api: PhotoApi) => createPhotoActions(photoCallbacks(reader, api));

type TodayApi = { get: typeof getWeek; put: typeof putDay; makeMeta?: MetaProvider } & PhotoApi;

export const createTodayStore = (api?: TodayApi, first = localDay(new Date())) => {
  const resolved: TodayApi = api ?? { get: getWeek, put: putDay, makeMeta: sessionWriteMeta };
  const box = stateBox(first);
  const reader: Reader = { ...box, get: resolved.get, requests: new Map(), watched: new Set(), weekEpochs: new Map() };
  const writes = writerFor(reader, resolved.put, resolved.makeMeta);
  const setDayShown = (dayShown: boolean) => { if (box.snapshot().dayShown !== dayShown) box.publish({ dayShown }); };
  return {
    ...writes, ...createNoticeActions(box), ...photosFor(reader, resolved),
    refresh: (affected?: AffectedTask) => refresh(reader, affected), subscribe: box.subscribe, snapshot: box.snapshot,
    show: (today: string) => show(reader, today), select: (day: string) => select(reader, writes.closeEditors, day),
    leave: () => { box.publish({ visible: false, goneNotice: undefined }); reader.requests.clear(); writes.closeEditors(); },
    suspend: () => { if (box.snapshot().visible) box.publish({ visible: false }); writes.suspend(); },
    retryLoad: () => load(reader, mondayOf(box.snapshot().day)), setDayShown,
    watchWeeks: (weeks: readonly string[]) => { reader.watched = new Set(weeks); reconcile(reader, new Set()); },
    retryWeek: (week: string) => { if (!reader.requests.has(week)) load(reader, week); },
    lockTask: (id: string) => lockTask(reader, id), notifyRenamed: (r: Renamed) => notifyRenamed(reader, r),
    waitForTask: (id: string) => waitForTask(box, () => writes.flushTask(id), id, writes.retryFailedTask),
  };
};
