import { activeWeeks, bumpWeek, enteringWeeks, weekEpochOf } from '../calendar/week-watch';
import { appendBatch, settleBatch, type BatchFlight } from '../today/flight';
import { localDay, mondayOf } from '../today/days';
import { canKeepalive, getDiary, putDiary, type DiaryPutBody, type DiaryRange } from './api';
import {
  DIARY_DEBOUNCE_MS, diaryMaxLength, emptyDiaryDay, isDiaryComposing,
  joinAppendedText, MAX_DIARY_LENGTH, type DiaryDayState,
} from './logic';
import {
  applyPendingMerges, nextComposeStart, nextTypedDiary, parkDiaryComposition,
  resolveDiaryFlight, sendableDiaryText, type DiaryFlightResult,
} from './store-flight';
import { diaryShowPatch, makeDiaryBox, mergeLoadedWeek, shouldLoadDiaryWeek, weekEndOf, type WeekReq } from './store-weeks';

type DiaryLoad = 'loading' | 'ready' | 'failed';
export type DiarySnapshot = {
  day: string;
  today: string;
  entries: Readonly<Record<string, DiaryDayState>>;
  weeks: Readonly<Record<string, { load: DiaryLoad }>>;
  visible: boolean;
  epoch: number;
};

type Api = { get: typeof getDiary; put: typeof putDiary };
type StoreEnv = {
  api: Api;
  writer: string;
  seq: number;
  timers: Map<string, ReturnType<typeof setTimeout>>;
  flights: Map<string, BatchFlight<DiaryPutBody, DiaryFlightResult>>;
  weekReqs: Map<string, WeekReq>;
  watched: Set<string>;
  weekEpochs: Map<string, number>;
  get: () => DiarySnapshot;
  publish: (patch: Partial<DiarySnapshot>) => void;
};

const makeWriter = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `w-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const entryOf = (env: StoreEnv, day: string): DiaryDayState => env.get().entries[day] ?? emptyDiaryDay();

const setEntry = (env: StoreEnv, day: string, entry: DiaryDayState, bumpEpoch = false) => {
  const s = env.get();
  if (bumpEpoch) bumpWeek(env.weekEpochs, mondayOf(day));
  env.publish({ entries: { ...s.entries, [day]: entry } });
};

const clearTimer = (env: StoreEnv, day: string) => { const t = env.timers.get(day); if (t !== undefined) { clearTimeout(t); env.timers.delete(day); } };

const finishWeek = (env: StoreEnv, week: string, req: WeekReq, data?: DiaryRange) => {
  const s = env.get();
  if (env.weekReqs.get(week) !== req) return;
  env.weekReqs.delete(week);
  // Drop any week answer older than a save so stale server reads never overwrite fresh text.
  if (data && req.epoch < weekEpochOf(env.weekEpochs, week)) { if (s.visible) loadWeek(env, week); return; }
  env.publish({ weeks: { ...s.weeks, [week]: { load: data ? 'ready' : 'failed' } }, entries: data ? mergeLoadedWeek(s.entries, data) : s.entries });
};

const loadWeek = (env: StoreEnv, week: string) => {
  const s = env.get();
  const req: WeekReq = { epoch: weekEpochOf(env.weekEpochs, week) };
  env.weekReqs.set(week, req);
  env.publish({ weeks: { ...s.weeks, [week]: { load: 'loading' } } });
  void env.api.get(week, weekEndOf(week)).then((data) => finishWeek(env, week, req, data), () => finishWeek(env, week, req));
};

const reconcileWeeks = (env: StoreEnv, refresh: boolean | ReadonlySet<string>) => {
  const s = env.get();
  const active = activeWeeks(s.visible, s.day, s.today, env.watched);
  env.weekReqs.forEach((_req, week) => { if (!active.has(week)) env.weekReqs.delete(week); });
  active.forEach((week) => {
    const forced = refresh === true || (refresh !== false && refresh.has(week));
    if (shouldLoadDiaryWeek(s, week, env.weekReqs.has(week), forced)) loadWeek(env, week);
  });
};

const received = (env: StoreEnv, day: string, result: DiaryFlightResult) => {
  const flight = env.flights.get(day);
  if (!flight) return;
  const ordered = settleBatch(flight, result.req, result);
  if (!ordered) return;
  env.flights.delete(day);
  const { next, sendAgain } = resolveDiaryFlight(entryOf(env, day), ordered);
  setEntry(env, day, next, true);
  if (sendAgain) sendDay(env, day, false);
  else clearTimer(env, day);
};

const readyToSend = (raw: DiaryDayState) =>
  raw.committed && !raw.committed.ready && isDiaryComposing(raw)
    ? { ...raw, committed: { ...raw.committed, ready: true } } : raw;

function sendDay(env: StoreEnv, day: string, keepalive: boolean, allowOverlap = false) {
  clearTimer(env, day);
  const raw = entryOf(env, day);
  const cur = readyToSend(raw);
  const text = sendableDiaryText(cur);
  if (text === undefined || text.length > MAX_DIARY_LENGTH) { if (cur !== raw) setEntry(env, day, cur); return; }
  const nextSeq = env.seq + 1;
  const body: DiaryPutBody = { text, base: cur.version, writer: env.writer, seq: nextSeq };
  const useKeepalive = canKeepalive(JSON.stringify(body));
  const sameBusy = cur.inFlight?.text === text && !(keepalive && !useKeepalive);
  if (cur.inFlight && (!allowOverlap || sameBusy)) return;
  env.seq = nextSeq;
  setEntry(env, day, { ...cur, inFlight: { text, seq: env.seq }, status: 'saving' }, true);
  env.flights.set(day, appendBatch(env.flights.get(day), body));
  void env.api.put(day, body, { keepalive: useKeepalive }).then(
    (reply) => received(env, day, { req: body, reply }),
    (err) => received(env, day, { req: body, err }),
  );
}

const scheduleSave = (env: StoreEnv, day: string) => {
  clearTimer(env, day);
  env.timers.set(day, setTimeout(() => sendDay(env, day, false), DIARY_DEBOUNCE_MS));
};

const flushDay = (env: StoreEnv, day: string, keepalive: boolean, allowOverlap: boolean, park: boolean) => {
  const cur = entryOf(env, day);
  const committed = cur.committed ? { ...cur.committed, ready: true } : cur.committed;
  const hold = cur.hold === 'composition' ? 'composition-flush' : cur.hold;
  if (committed !== cur.committed || hold !== cur.hold) setEntry(env, day, { ...cur, committed, hold });
  sendDay(env, day, keepalive, allowOverlap);
  if (park && isDiaryComposing(entryOf(env, day))) setEntry(env, day, parkDiaryComposition(entryOf(env, day)));
};

const flushAll = (env: StoreEnv, keepalive: boolean, park = false) =>
  Object.keys(env.get().entries).forEach((day) => flushDay(env, day, keepalive, true, park));

const typeDiary = (env: StoreEnv, day: string, text: string, composing: boolean) => {
  const { next, action } = nextTypedDiary(entryOf(env, day), text, composing);
  setEntry(env, day, next);
  if (action === 'send') sendDay(env, day, false);
  else if (action === 'schedule') scheduleSave(env, day);
  else if (action === 'cancel') clearTimer(env, day);
};

const appendDiary = (env: StoreEnv, day: string, added: string): { ok: boolean } => {
  const current = entryOf(env, day).text;
  const joined = joinAppendedText(current, added, diaryMaxLength(current) ?? MAX_DIARY_LENGTH);
  if (!joined.ok) return { ok: false };
  typeDiary(env, day, joined.text, false);
  sendDay(env, day, false);
  return { ok: true };
};

const switchDay = (env: StoreEnv, day: string) => {
  const s = env.get();
  if (s.day === day) return;
  const prevActive = activeWeeks(s.visible, s.day, s.today, env.watched);
  env.publish({ day });
  flushDay(env, s.day, false, false, true);
  const next = env.get();
  reconcileWeeks(env, enteringWeeks(prevActive, activeWeeks(next.visible, next.day, next.today, env.watched)));
};

const retryDay = (env: StoreEnv, day: string) => {
  const cur = applyPendingMerges(entryOf(env, day));
  if (cur.status === 'too_long') { setEntry(env, day, { ...cur, committed: undefined }); return; }
  setEntry(env, day, { ...cur, committed: undefined, status: 'idle', hold: undefined, composing: false, dirty: true });
  sendDay(env, day, false);
};

const navMethods = (env: StoreEnv) => ({
  show: (today: string) => { env.publish(diaryShowPatch(env.get(), today, env.watched)); reconcileWeeks(env, true); },
  select: (day: string) => switchDay(env, day),
  suspend: () => flushAll(env, true, false),
  leave: () => { flushAll(env, false, true); env.publish({ visible: false }); env.weekReqs.clear(); },
});

const watchDiaryWeeks = (env: StoreEnv, weeks: readonly string[]) => {
  const s = env.get();
  const prev = activeWeeks(s.visible, s.day, s.today, env.watched);
  env.watched = new Set(weeks);
  reconcileWeeks(env, enteringWeeks(prev, activeWeeks(s.visible, s.day, s.today, env.watched)));
};

export const createDiaryStore = (api: Api = { get: getDiary, put: putDiary }, first = localDay(new Date())) => {
  const box = makeDiaryBox(first);
  const env: StoreEnv = { api, writer: makeWriter(), seq: 0, timers: new Map(), flights: new Map(), weekReqs: new Map(), watched: new Set(), weekEpochs: new Map(), ...box };
  return {
    subscribe: box.subscribe, snapshot: box.get, ...navMethods(env),
    compose: (day: string) => setEntry(env, day, nextComposeStart(entryOf(env, day))),
    type: (day: string, text: string, composing: boolean) => typeDiary(env, day, text, composing),
    flush: (day: string, park = false) => flushDay(env, day, false, false, park), retry: (day: string) => retryDay(env, day),
    retryLoad: (day: string) => loadWeek(env, mondayOf(day)), watchWeeks: (weeks: readonly string[]) => watchDiaryWeeks(env, weeks),
    retryWeek: (week: string) => { if (!env.weekReqs.has(week)) loadWeek(env, week); }, append: (day: string, added: string) => appendDiary(env, day, added),
  };
};
