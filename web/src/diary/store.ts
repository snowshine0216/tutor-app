import { canKeepalive, DiaryRequestError, getDiary, putDiary, type DiaryRange } from './api';
import { addDays, localDay, mondayOf } from '../today/days';
import {
  DIARY_DEBOUNCE_MS, DIARY_SOFT_LIMIT, emptyDiaryDay, hasWaitingDiary,
  joinAppendedText, reconcileMerge, type DiaryDayState,
} from './logic';

export type DiaryLoad = 'loading' | 'ready' | 'failed';
export type DiarySnapshot = {
  day: string;
  today: string;
  entries: Readonly<Record<string, DiaryDayState>>;
  weeks: Readonly<Record<string, { load: DiaryLoad }>>;
  visible: boolean;
  epoch: number;
};

type Api = { get: typeof getDiary; put: typeof putDiary };
type WeekReq = { epoch: number };
type StoreEnv = {
  api: Api;
  writer: string;
  seq: number;
  timers: Map<string, ReturnType<typeof setTimeout>>;
  weekReqs: Map<string, WeekReq>;
  get: () => DiarySnapshot;
  publish: (patch: Partial<DiarySnapshot>) => void;
};

const makeWriter = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `w-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const makeBox = (first: string) => {
  let state: DiarySnapshot = { day: first, today: first, entries: {}, weeks: {}, visible: false, epoch: 0 };
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<DiarySnapshot>) => {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  };
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  };
  return { get: () => state, publish, subscribe };
};

const entryOf = (env: StoreEnv, day: string): DiaryDayState => env.get().entries[day] ?? emptyDiaryDay();

const setEntry = (env: StoreEnv, day: string, entry: DiaryDayState, bumpEpoch = false) => {
  const s = env.get();
  env.publish({ entries: { ...s.entries, [day]: entry }, epoch: s.epoch + Number(bumpEpoch) });
};

const clearTimer = (env: StoreEnv, day: string) => {
  const t = env.timers.get(day);
  if (t !== undefined) { clearTimeout(t); env.timers.delete(day); }
};

const weekHasWaiting = (state: DiarySnapshot, week: string) =>
  Object.entries(state.entries).some(([day, entry]) => mondayOf(day) === week && hasWaitingDiary(entry));

const mergeLoadedWeek = (entries: Readonly<Record<string, DiaryDayState>>, data: DiaryRange) =>
  data.days.reduce<Record<string, DiaryDayState>>((acc, row) => {
    const existing = acc[row.day];
    if (existing && hasWaitingDiary(existing)) return acc;
    return {
      ...acc,
      [row.day]: {
        text: row.text, version: row.version, dirty: false, composing: false,
        status: existing?.status === 'saved' ? 'saved' : 'idle', mergedNotice: false,
      },
    };
  }, { ...entries });

const finishWeek = (env: StoreEnv, week: string, req: WeekReq, data?: DiaryRange) => {
  const s = env.get();
  if (env.weekReqs.get(week) !== req) return;
  env.weekReqs.delete(week);
  // Drop any week answer older than a save so stale server reads never overwrite fresh text.
  if (data && req.epoch < s.epoch) {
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
  const req: WeekReq = { epoch: s.epoch };
  env.weekReqs.set(week, req);
  env.publish({ weeks: { ...s.weeks, [week]: { load: 'loading' } } });
  void env.api.get(week, addDays(week, 6)).then(
    (data) => finishWeek(env, week, req, data),
    () => finishWeek(env, week, req),
  );
};

const reconcileWeeks = (env: StoreEnv, force: boolean) => {
  const s = env.get();
  if (!s.visible) return;
  const targets = new Set([mondayOf(s.day), mondayOf(s.today)]);
  targets.forEach((week) => {
    if (env.weekReqs.has(week)) return;
    const loaded = s.weeks[week]?.load;
    if (!loaded || (force && !weekHasWaiting(s, week))) loadWeek(env, week);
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

const sendDay = (env: StoreEnv, day: string, keepalive: boolean) => {
  clearTimer(env, day);
  const cur = entryOf(env, day);
  if (cur.inFlight || cur.composing || !cur.dirty) return;
  env.seq += 1;
  const seq = env.seq;
  const body = { text: cur.text, base: cur.version, writer: env.writer, seq };
  setEntry(env, day, { ...cur, inFlight: { text: cur.text, seq }, status: 'saving' }, true);
  const allowKeepalive = keepalive && canKeepalive(JSON.stringify(body));
  void env.api.put(day, body, { keepalive: allowKeepalive }).then(
    (reply) => handlePutOk(env, day, body.text, reply),
    (err) => handlePutErr(env, day, err),
  );
};

function scheduleSave(env: StoreEnv, day: string) {
  clearTimer(env, day);
  const timer = setTimeout(() => sendDay(env, day, false), DIARY_DEBOUNCE_MS);
  env.timers.set(day, timer);
}

const flushAll = (env: StoreEnv, keepalive: boolean) => {
  Object.entries(env.get().entries).forEach(([day, entry]) => {
    if (entry.dirty && !entry.composing && !entry.inFlight && entry.status !== 'failed' && entry.status !== 'too_long') {
      sendDay(env, day, keepalive);
    }
  });
};

const typeDiary = (env: StoreEnv, day: string, text: string, composing: boolean) => {
  const cur = entryOf(env, day);
  const next: DiaryDayState = {
    ...cur, text, dirty: true, composing,
    status: composing ? cur.status : (cur.status === 'failed' || cur.status === 'too_long' ? 'idle' : cur.status),
  };
  setEntry(env, day, next);
  if (composing) { clearTimer(env, day); return; }
  if (!next.inFlight) scheduleSave(env, day);
};

const appendDiary = (env: StoreEnv, day: string, added: string): { ok: boolean } => {
  const cur = entryOf(env, day);
  const joined = joinAppendedText(cur.text, added, cur.text.length > DIARY_SOFT_LIMIT ? 20_000 : DIARY_SOFT_LIMIT);
  if (!joined.ok) return { ok: false };
  typeDiary(env, day, joined.text, false);
  sendDay(env, day, false);
  return { ok: true };
};

export const createDiaryStore = (api: Api = { get: getDiary, put: putDiary }, first = localDay(new Date())) => {
  const box = makeBox(first);
  const env: StoreEnv = { api, writer: makeWriter(), seq: 0, timers: new Map(), weekReqs: new Map(), ...box };
  return {
    subscribe: box.subscribe,
    snapshot: box.get,
    show: (today: string) => {
      const s = env.get();
      env.publish({ visible: true, today, day: s.day === s.today ? today : s.day });
      reconcileWeeks(env, true);
    },
    select: (day: string) => {
      const prev = env.get().day;
      if (prev === day) return;
      sendDay(env, prev, false);
      env.publish({ day });
      reconcileWeeks(env, false);
    },
    compose: (day: string) => { clearTimer(env, day); setEntry(env, day, { ...entryOf(env, day), composing: true }); },
    type: (day: string, text: string, composing: boolean) => typeDiary(env, day, text, composing),
    flush: (day: string) => sendDay(env, day, false),
    retry: (day: string) => { setEntry(env, day, { ...entryOf(env, day), status: 'idle', dirty: true }); sendDay(env, day, false); },
    retryLoad: (day: string) => loadWeek(env, mondayOf(day)),
    append: (day: string, added: string) => appendDiary(env, day, added),
    suspend: () => flushAll(env, true),
    leave: () => { flushAll(env, false); env.publish({ visible: false }); env.weekReqs.clear(); },
  };
};
