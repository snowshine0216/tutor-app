import { activeWeeks, bumpWeek, enteringWeeks, isAffectedWeek, markWeeksOld, weekEpochOf } from '../calendar/week-watch';
import { getWeek, putDay, type TaskPutReply, type Week } from './api';
import { addDays, localDay, mondayOf } from './days';
import { createPhotoActions, nextHeldPhotos, nextMessages, nextPhotoStates, type PhotoApi } from './photo-actions';
import { withoutTaskPhoto, withTaskPhotos, type HeldPhoto, type TaskPhotoState } from './photo-state';
import { clearCheckMessagesMatching, dismissPhotoState, nextPhotoWeeks, recoveredEntries, remapPhotoRecord, remapUnsavableEntries, type TaskRenameInfo } from './photo-store-ops';
import { isDayShown, stateBox, updateWeek, withoutTask, type AffectedTask, type Load, type TodaySnapshot, type WeekState } from './store-state';
import type { SectionApi } from './sections-api';
import { createSectionActions } from './store-layout';
import { hasPending, weekDisposition, type Entry } from './saving';
import { createNoticeActions, goneRecordFor, upsertGoneRecord } from './unsaved';
import { waitForTask } from './wait-task';
import { sessionWriteMeta, type MetaProvider } from './write-meta';
import { createWrites, type Entries } from './writes';

export type { Load, TodaySnapshot };
type Request = { epoch: number; week: number; version: { sections: number; order: number } };
type LayoutCtrl = ReturnType<typeof createSectionActions>;
type Reader = ReturnType<typeof stateBox> & {
  get: typeof getWeek; requests: Map<string, Request>; watched: Set<string>;
  weekEpochs: Map<string, number>; loadedWeeks: Map<string, number>; checkToken: number; layout: LayoutCtrl;
};

const wanted = (reader: Reader, state = reader.snapshot()) =>
  activeWeeks(state.visible, state.day, state.today, reader.watched);
const overlapsSave = (entries: Entries, week: string) =>
  Object.values(entries).some((entry) => entry.sent && mondayOf(entry.day) === week);
const cancelCheck = (reader: Reader) => { reader.checkToken += 1; };

function complete(reader: Reader, week: string, request: Request, data?: Week) {
  const state = reader.snapshot();
  const disposition = weekDisposition(request, reader.requests.get(week), state.epoch);
  if (disposition === 'ignore') return;
  if (disposition === 'reload' || request.week !== weekEpochOf(reader.weekEpochs, week)) { load(reader, week); return; }
  reader.requests.delete(week);
  if (data) bumpWeek(reader.loadedWeeks, week);
  const nextData = data ? reader.layout.applyLoadedWeek(data, request.version.order) : undefined;
  const result: WeekState = nextData ? { load: 'ready', data: nextData, overlapsSave: overlapsSave(state.entries, week) } : { ...state.weeks[week], load: 'failed' };
  const freshSections = data?.sections && request.version.sections === reader.layout.version().sections ? { sections: data.sections } : {};
  reader.publish({ weeks: { ...state.weeks, [week]: result }, entries: nextData ? recoveredEntries(state.entries, nextData) : state.entries, ...freshSections });
}

function load(reader: Reader, week: string) {
  const { epoch, weeks } = reader.snapshot();
  const request = { epoch, week: weekEpochOf(reader.weekEpochs, week), version: reader.layout.version() };
  reader.requests.set(week, request);
  reader.publish({ weeks: { ...weeks, [week]: { ...weeks[week], load: 'loading' } } });
  void reader.get(week, addDays(week, 6)).then((d) => complete(reader, week, request, d), () => complete(reader, week, request));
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
  const sent = task?.noteMerged && rawSent ? { ...rawSent, note: task.note } : rawSent;
  const cleanSent = sent ? Object.fromEntries(Object.entries(sent).filter(([, v]) => v !== undefined)) : undefined;
  const patchForWeek = cleanSent && Object.keys(cleanSent).length ? cleanSent : undefined;
  const weeks = task && view?.data ? { ...state.weeks, [week]: { ...view, data: updateWeek(view.data, entry.day, task, patchForWeek) } } : state.weeks;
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
  if (!state.visible || day !== state.day) cancelCheck(reader);
  const autoDay = day === state.day ? state.autoDay : (state.autoDay ?? 0) + 1;
  const active = activeWeeks(true, day, today, reader.watched);
  const weeks = markWeeksOld(state.weeks, (week) => !active.has(week));
  reader.publish({ visible: true, today, day, autoDay, weeks, goneNotice: day === state.day ? state.goneNotice : undefined });
  reconcile(reader, active);
};

const select = (reader: Reader, closeEditors: () => void, day: string) => {
  const previous = reader.snapshot().day;
  if (day === previous) return;
  const prevActive = wanted(reader);
  const before = mondayOf(previous), after = mondayOf(day);
  const keepBefore = before !== after && reader.requests.has(before) ? [before] : [];
  cancelCheck(reader);
  closeEditors();
  reader.publish({ day, goneNotice: undefined });
  const entering = enteringWeeks(prevActive, wanted(reader));
  reconcile(reader, new Set([...entering, ...(before !== after ? [after] : []), ...keepBefore]));
};

const refresh = (reader: Reader, affected?: AffectedTask) => {
  const state = reader.snapshot();
  const weeks = markWeeksOld(state.weeks, (w) => isAffectedWeek(w, affected), (_w, v) => (affected && v.data ? { ...v, data: withoutTask(v.data, affected) } : v));
  reader.publish({ epoch: state.epoch + 1, weeks });
  reconcile(reader, wanted(reader));
};

const lockTask = (reader: Reader, id: string) => {
  const locked = reader.snapshot().lockedIds;
  if (locked?.has(id)) return undefined;
  reader.publish({ lockedIds: new Set([...(locked ?? []), id]) });
  return () => reader.publish({ lockedIds: new Set([...(reader.snapshot().lockedIds ?? [])].filter((key) => key !== id)) });
};

const notifyRenamed = (reader: Reader, r: TaskRenameInfo) => {
  const state = reader.snapshot();
  reader.publish({
    lastRename: r.oldId === r.newId ? state.lastRename : { ...r, seq: (state.lastRename?.seq ?? 0) + 1 },
    entries: remapUnsavableEntries(state.entries, r),
    photos: remapPhotoRecord(state.photos, r),
    heldPhotos: remapPhotoRecord(state.heldPhotos, r),
    checkMessages: remapPhotoRecord(state.checkMessages, r),
  });
};

const finishPhoto = (reader: Reader, key: string, day: string, map: (data: Week) => Week, reload: boolean, clearHeld = false, loadedAt?: number) => {
  const state = reader.snapshot();
  const week = mondayOf(day);
  const stale = loadedAt !== undefined && loadedAt !== weekEpochOf(reader.loadedWeeks, week);
  const isWanted = wanted(reader, state).has(week);
  const heldPhotos = clearHeld ? nextHeldPhotos(state.heldPhotos, key) : state.heldPhotos;
  bumpWeek(reader.weekEpochs, week);
  reader.publish({ weeks: nextPhotoWeeks(state, day, map, stale, isWanted), photos: nextPhotoStates(state.photos, key), heldPhotos });
  if ((reload || stale) && isWanted) load(reader, week);
};

const photoCallbacks = (reader: Reader, api: PhotoApi) => ({
  api, states: () => reader.snapshot().photos, held: () => reader.snapshot().heldPhotos,
  blocked: (id: string) => reader.snapshot().lockedIds?.has(id) === true,
  gone: (key: string) => ['gone', 'gone-note'].includes(reader.snapshot().entries[key]?.status ?? ''),
  weekVersion: (day: string) => weekEpochOf(reader.loadedWeeks, mondayOf(day)), onUserAction: () => cancelCheck(reader),
  set: (key: string, next?: TaskPhotoState) => reader.publish({ photos: nextPhotoStates(reader.snapshot().photos, key, next) }),
  setCheckMessage: (key: string, msg?: string) => reader.publish({ checkMessages: nextMessages(reader.snapshot().checkMessages, key, msg) }),
  settled: (key: string, day: string, id: string, photos: readonly { name: string; url: string }[], clearHeld: boolean, loadedAt?: number) =>
    finishPhoto(reader, key, day, (d) => withTaskPhotos(d, day, id, photos), false, clearHeld, loadedAt),
  deleted: (key: string, day: string, id: string, name: string, loadedAt?: number) =>
    finishPhoto(reader, key, day, (d) => withoutTaskPhoto(d, day, id, name), true, false, loadedAt),
  failed: (key: string, day: string, failure: TaskPhotoState | undefined, reload: boolean, hold?: HeldPhoto) => {
    const state = reader.snapshot();
    if (reload) bumpWeek(reader.weekEpochs, mondayOf(day));
    reader.publish({ photos: nextPhotoStates(state.photos, key, failure), heldPhotos: hold ? nextHeldPhotos(state.heldPhotos, key, hold) : state.heldPhotos });
    if (reload && wanted(reader, state).has(mondayOf(day))) load(reader, mondayOf(day));
  },
  dismiss: (key: string) => { const patch = dismissPhotoState(reader.snapshot(), key); if (patch) { cancelCheck(reader); reader.publish(patch); } },
});

const writerFor = (reader: Reader, put: typeof putDay, makeMeta?: MetaProvider) => createWrites({
  put, makeMeta, entries: () => reader.snapshot().entries,
  blocked: (id) => reader.snapshot().lockedIds?.has(id) === true,
  onUserAction: () => cancelCheck(reader),
  change: (key, entry, started) => change(reader, key, entry, started),
  settled: (key, entry, task) => settled(reader, key, entry, task),
});

type TodayApi = { get: typeof getWeek; put: typeof putDay; makeMeta?: MetaProvider; sections?: SectionApi } & PhotoApi;

const buildStoreView = (reader: Reader, box: ReturnType<typeof stateBox>, writes: ReturnType<typeof writerFor>, resolved: TodayApi) => ({
  ...writes, ...createNoticeActions(box), ...createPhotoActions(photoCallbacks(reader, resolved)), ...reader.layout.actions,
  refresh: (affected?: AffectedTask) => refresh(reader, affected), subscribe: box.subscribe, snapshot: box.snapshot,
  show: (today: string) => show(reader, today), select: (day: string) => select(reader, writes.closeEditors, day),
  leave: () => { cancelCheck(reader); box.publish({ visible: false, goneNotice: undefined }); reader.requests.clear(); writes.closeEditors(); },
  suspend: () => { if (box.snapshot().visible) { cancelCheck(reader); box.publish({ visible: false }); } writes.suspend(); },
  retryLoad: () => load(reader, mondayOf(box.snapshot().day)),
  setDayShown: (dayShown: boolean) => { if (box.snapshot().dayShown !== dayShown) { cancelCheck(reader); box.publish({ dayShown }); } },
  watchWeeks: (weeks: readonly string[]) => { const prev = wanted(reader); reader.watched = new Set(weeks); reconcile(reader, enteringWeeks(prev, wanted(reader))); },
  retryWeek: (week: string) => { if (!reader.requests.has(week)) load(reader, week); },
  lockTask: (id: string) => lockTask(reader, id), notifyRenamed: (r: TaskRenameInfo) => notifyRenamed(reader, r),
  waitForTask: (id: string) => waitForTask(box, () => writes.flushTask(id), id, writes.retryFailedTask),
  checkToken: () => reader.checkToken, cancelCheck: () => cancelCheck(reader),
  clearCheckMessage: (msg: string) => { const next = clearCheckMessagesMatching(box.snapshot().checkMessages, msg); if (next) box.publish({ checkMessages: next }); },
});
export const createTodayStore = (api?: TodayApi, first = localDay(new Date())) => {
  const resolved: TodayApi = api ?? { get: getWeek, put: putDay, makeMeta: sessionWriteMeta };
  const box = stateBox(first);
  const layout = createSectionActions(box, resolved.sections);
  const reader: Reader = { ...box, get: resolved.get, requests: new Map(), watched: new Set(), weekEpochs: new Map(), loadedWeeks: new Map(), checkToken: 0, layout };
  return buildStoreView(reader, box, writerFor(reader, resolved.put, resolved.makeMeta), resolved);
};
