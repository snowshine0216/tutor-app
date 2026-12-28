import { activeWeeks, bumpWeek, weekEpochOf } from '../calendar/week-watch';
import { canKeepalive, DiaryRequestError, getDiary, putDiary, type DiaryRange } from './api';
import { localDay, mondayOf } from '../today/days';
import {
  DIARY_DEBOUNCE_MS, DIARY_SOFT_LIMIT, emptyDiaryDay,
  joinAppendedText, reconcileMerge, type DiaryDayState,
} from './logic';
import { makeDiaryBox, mergeLoadedWeek, weekEndOf, weekHasWaiting, type WeekReq } from './store-weeks';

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
  weekReqs: Map<string, WeekReq>;
  watched: Set<string>;
  weekEpochs: Map<string, number>;
  get: () => DiarySnapshot;
  publish: (patch: Partial<DiarySnapshot>) => void;
};

const makeWriter = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `w-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const entryOf = (env: StoreEnv, day: string): DiaryDayState => env.get().entries[day] ?? emptyDiaryDay();

const setEntry = (env: StoreEnv, day: string, entry: DiaryDayState, bumpEpoch = false) => {
  const s = env.get();
  if (bumpEpoch) bumpWeek(env.weekEpochs, mondayOf(day));
  env.publish({ entries: { ...s.entries, [day]: entry } });
};

const clearTimer = (env: StoreEnv, day: string) => {
  const t = env.timers.get(day);
  if (t !== undefined) { clearTimeout(t); env.timers.delete(day); }
};

const finishWeek = (env: StoreEnv, week: string, req: WeekReq, data?: DiaryRange) => {
  const s = env.get();
  if (env.weekReqs.get(week) !== req) return;
  env.weekReqs.delete(week);
  // Drop any week answer older than a save so stale server reads never overwrite fresh text.
  if (data && req.epoch < weekEpochOf(env.weekEpochs, week)) {
    if (s.visible) loadWeek(env, week);
    return;
  }
  env.publish({
    weeks: { ...s.weeks, [week]: { load: data ? 'ready' : 'failed' } },
    entries: data ? mergeLoadedWeek(s.entries, data) : s.entries,
  });
};

const loadWeek = (env: StoreEnv, week: string) => {
  const s = env.get();
  const req: WeekReq = { epoch: weekEpochOf(env.weekEpochs, week) };
  env.weekReqs.set(week, req);
  env.publish({ weeks: { ...s.weeks, [week]: { load: 'loading' } } });
  void env.api.get(week, weekEndOf(week)).then(
    (data) => finishWeek(env, week, req, data),
    () => finishWeek(env, week, req),
  );
};

const reconcileWeeks = (env: StoreEnv, force: boolean) => {
  const s = env.get();
  const active = activeWeeks(s.visible, s.day, s.today, env.watched);
  env.weekReqs.forEach((_req, week) => { if (!active.has(week)) env.weekReqs.delete(week); });
  const forced = force ? new Set([mondayOf(s.day), mondayOf(s.today)]) : new Set<string>();
  active.forEach((week) => {
    if (env.weekReqs.has(week)) return;
    const loaded = s.weeks[week]?.load;
    if (!loaded || (forced.has(week) && !weekHasWaiting(s, week))) loadWeek(env, week);
  });
};

const handlePutOk = (env: StoreEnv, day: string, sentText: string, reply: { text: string; version: number; merged: boolean }) => {
  const cur = entryOf(env, day);
  const nextText = reply.merged ? reconcileMerge(cur.text, sentText, reply.text) : cur.text;
  const stillDirty = nextText !== reply.text;
  setEntry(env, day, {
    ...cur, text: nextText, version: reply.version, dirty: stillDirty, inFlight: undefined,
    status: stillDirty ? 'idle' : 'saved', mergedNotice: reply.merged || cur.mergedNotice, tooLongOther: undefined,
  }, true);
  if (stillDirty && !cur.composing) sendDay(env, day, false);
};

const handlePutErr = (env: StoreEnv, day: string, err: unknown) => {
  const cur = entryOf(env, day);
  if (err instanceof DiaryRequestError && err.conflict) {
    // Keep base version unchanged so shortening her text later still triggers a safe merge.
    setEntry(env, day, {
      ...cur, inFlight: undefined, dirty: true, status: 'too_long', tooLongOther: err.conflict.text,
    }, true);
    return;
  }
  setEntry(env, day, { ...cur, inFlight: undefined, dirty: true, status: 'failed' }, true);
};

function sendDay(env: StoreEnv, day: string, keepalive: boolean) {
  clearTimer(env, day);
  const cur = entryOf(env, day);
  if (cur.inFlight || cur.composing || !cur.dirty) return;
  if (cur.status === 'failed' || cur.status === 'too_long') return;
  env.seq += 1;
  const body = { text: cur.text, base: cur.version, writer: env.writer, seq: env.seq };
  setEntry(env, day, { ...cur, inFlight: { text: cur.text, seq: env.seq }, status: 'saving' }, true);
  const allowKeepalive = keepalive && canKeepalive(JSON.stringify(body));
  void env.api.put(day, body, { keepalive: allowKeepalive }).then(
    (reply) => handlePutOk(env, day, body.text, reply),
    (err) => handlePutErr(env, day, err),
  );
}

const scheduleSave = (env: StoreEnv, day: string) => {
  clearTimer(env, day);
  env.timers.set(day, setTimeout(() => sendDay(env, day, false), DIARY_DEBOUNCE_MS));
};

const flushAll = (env: StoreEnv, keepalive: boolean) => {
  Object.entries(env.get().entries).forEach(([day, entry]) => {
    if (entry.dirty && !entry.composing && !entry.inFlight && entry.status !== 'failed' && entry.status !== 'too_long') {
      sendDay(env, day, keepalive);
    }
  });
};

const typeDiary = (env: StoreEnv, day: string, text: string, composing: boolean) => {
  const cur = entryOf(env, day);
  const status = composing ? cur.status : (cur.status === 'failed' || cur.status === 'too_long' ? 'idle' : cur.status);
  const next: DiaryDayState = { ...cur, text, dirty: true, composing, status };
  setEntry(env, day, next);
  if (composing) { clearTimer(env, day); return; }
  if (!next.inFlight) scheduleSave(env, day);
};

const appendDiary = (env: StoreEnv, day: string, added: string): { ok: boolean } => {
  const cur = entryOf(env, day);
  const joined = joinAppendedText(cur.text, added, DIARY_SOFT_LIMIT);
  if (!joined.ok) return { ok: false };
  typeDiary(env, day, joined.text, false);
  sendDay(env, day, false);
  return { ok: true };
};

const navMethods = (env: StoreEnv) => ({
  show: (today: string) => {
    const s = env.get();
    env.publish({ visible: true, today, day: s.day === s.today ? today : s.day });
    reconcileWeeks(env, true);
  },
  select: (day: string) => {
    if (env.get().day === day) return;
    sendDay(env, env.get().day, false);
    env.publish({ day });
    reconcileWeeks(env, false);
  },
  suspend: () => flushAll(env, true),
  leave: () => { flushAll(env, false); env.publish({ visible: false }); env.weekReqs.clear(); },
});

const storeMethods = (env: StoreEnv) => ({
  ...navMethods(env),
  compose: (day: string) => { clearTimer(env, day); setEntry(env, day, { ...entryOf(env, day), composing: true }); },
  type: (day: string, text: string, composing: boolean) => typeDiary(env, day, text, composing),
  flush: (day: string) => sendDay(env, day, false),
  retry: (day: string) => { setEntry(env, day, { ...entryOf(env, day), status: 'idle', dirty: true }); sendDay(env, day, false); },
  retryLoad: (day: string) => loadWeek(env, mondayOf(day)),
  watchWeeks: (weeks: readonly string[]) => { env.watched = new Set(weeks); reconcileWeeks(env, false); },
  retryWeek: (week: string) => { if (!env.weekReqs.has(week)) loadWeek(env, week); },
  append: (day: string, added: string) => appendDiary(env, day, added),
});

export const createDiaryStore = (api: Api = { get: getDiary, put: putDiary }, first = localDay(new Date())) => {
  const box = makeDiaryBox(first);
  const env: StoreEnv = { api, writer: makeWriter(), seq: 0, timers: new Map(), weekReqs: new Map(), watched: new Set(), weekEpochs: new Map(), ...box };
  return { subscribe: box.subscribe, snapshot: box.get, ...storeMethods(env) };
};
