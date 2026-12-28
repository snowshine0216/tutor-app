import { afterEach, expect, it, vi } from 'vitest';
import { TaskRequestError, type Patch, type Task, type Week } from './api';
import { deferred, task as baseTask } from './fixtures.test-helper';
import { buildRequest, formFor, type FormDraft } from './form';
import { submitParentSave } from './parent-submit';
import { hasInvalidMinutes, hasSaveableChanges, isUnsaved } from './saving';
import { createTodayStore } from './store';
import { unsavedItems } from './unsaved';
import { dayTasks, saveMessage } from './view';
import { taskKey } from './writes';

const days = ['2026-12-28', '2026-12-29', '2026-12-30'] as const;
const phrases = ['今天', '今天我和', '今天我和妈妈', '今天我和妈妈去公园'] as const;
const openSyllables = ['jin', 'wo', 'ma', 'ta'] as const;

type PutCall = { day: string; id: string; patch: Patch; gate: ReturnType<typeof deferred<Task>> };
type ParentCall = {
  key: string; detail: string; fromNotice: boolean; sent: boolean; finished: boolean;
  gate: ReturnType<typeof deferred<{ id?: string }>>; done: Promise<void>;
};
type World = {
  store: ReturnType<typeof createTodayStore>;
  server: Map<string, Task>;
  puts: PutCall[];
  rev: { current: number };
  chosen: Map<string, string>;
  openDraft: Map<string, string>;
  seenGone: Set<string>;
  parentFlights: ParentCall[];
  expectedParents: Map<string, string>;
  retriedNotes: Set<string>;
  seq: number;
};

const rng = (seed: number) => {
  const s = { n: seed };
  return (max: number) => { s.n = (Math.imul(s.n, 1664525) + 1013904223) >>> 0; return Math.floor(s.n / 2 ** 32 * max); };
};

const makeWeek = (server: Map<string, Task>): Week => ({
  days: days.map((day) => { const row = server.get(taskKey(day, baseTask.id)); return { day, tasks: row ? [row] : [] }; }),
});

const createWorld = (): World => {
  const server = new Map<string, Task>(days.map((d) => [taskKey(d, baseTask.id), { ...baseTask }]));
  const world: World = {
    store: undefined as unknown as World['store'], server, puts: [], rev: { current: 0 },
    chosen: new Map(), openDraft: new Map(), seenGone: new Set(), parentFlights: [], expectedParents: new Map(), retriedNotes: new Set(), seq: 0,
  };
  const get = async () => makeWeek(world.server);
  const put = (id: string, day: string, patch: Patch) => {
    const gate = deferred<Task>();
    world.puts.push({ day, id, patch, gate });
    return gate.promise;
  };
  world.store = createTodayStore({ get, put }, days[0]);
  world.store.show(days[0]);
  return world;
};

const recordSeenGone = (w: World, day: string, key: string) => {
  const state = w.store.snapshot();
  if (state.visible && state.day === day) w.seenGone.add(key);
};

const settlePut = (w: World, pick: (n: number) => number) => {
  if (!w.puts.length) return;
  const idx = pick(w.puts.length);
  const [call] = w.puts.splice(idx, 1);
  const key = taskKey(call!.day, call!.id);
  const row = w.server.get(key);
  const mode = pick(3);
  if (!row || mode === 2) { recordSeenGone(w, call!.day, key); call!.gate.reject(new TaskRequestError(pick(2) ? 404 : 409)); return; }
  if (mode === 1) { call!.gate.reject(new TaskRequestError(500)); return; }
  const updated = { ...row, ...call!.patch };
  w.server.set(key, updated);
  call!.gate.resolve(updated);
};

const startParentEdit = (w: World, pick: (n: number) => number) => {
  if (w.store.snapshot().lockedIds?.has(baseTask.id)) return;
  const day = w.store.snapshot().day;
  const notices = w.store.snapshot().parentNotices ?? [];
  const kept = pick(2) === 1 && notices.length > 0 ? notices[0] : undefined;
  w.seq += 1;
  const key = kept ? kept.key : `edit/${day}/${baseTask.id}/${w.seq}`;
  const detail = `说明内容第${w.seq}次修改`;
  const draft: FormDraft = kept ? { ...kept.draft, detail } : { ...formFor(day, baseTask), detail };
  const gate = deferred<{ id?: string }>();
  const left = pick(2) === 1;
  const flight: ParentCall = { key, detail, fromNotice: Boolean(kept), sent: false, finished: false, gate, done: Promise.resolve() };
  const access = { running: { current: false }, revision: w.rev, mounted: { current: true }, setBusy: () => undefined, setFeedback: () => undefined, close: () => undefined, store: w.store };
  flight.done = submitParentSave(access, { key, day, request: buildRequest(draft, day, baseTask).request!, deleting: false, draft, task: baseTask, fromNotice: flight.fromNotice },
    () => { flight.sent = true; return gate.promise; }).finally(() => { flight.finished = true; });
  if (left) w.rev.current += 1;
  w.parentFlights.push(flight);
  if (left || flight.fromNotice) w.expectedParents.set(key, detail);
};

const settleParent = async (w: World, pick: (n: number) => number) => {
  const ready = w.parentFlights.filter((f) => f.sent && !f.finished);
  if (!ready.length) return;
  const flight = ready[pick(ready.length)]!;
  w.parentFlights = w.parentFlights.filter((f) => f !== flight);
  if (pick(2)) { flight.gate.reject(new TaskRequestError(500)); await flight.done; return; }
  w.expectedParents.delete(flight.key);
  flight.gate.resolve({ id: baseTask.id });
  await flight.done;
};

const typeAction = (w: World, action: number, pick: (n: number) => number) => {
  const state = w.store.snapshot();
  const row = w.store.actions(state.day, baseTask);
  const key = taskKey(state.day, baseTask.id);
  const locked = state.lockedIds?.has(baseTask.id) === true;
  const alive = !locked && state.entries[key]?.status !== 'gone' && state.entries[key]?.status !== 'gone-note';
  if (action === 0 && alive) { const text = phrases[pick(phrases.length)]!; row.type('note', text); w.chosen.set(key, text); return; }
  if (action === 1 && alive) {
    const base = w.chosen.get(key) ?? w.server.get(key)?.note ?? '';
    const syll = openSyllables[pick(openSyllables.length)]!;
    row.compose('note'); row.type('note', base + syll, true); w.openDraft.set(key, syll); return;
  }
  if (action === 2 && alive) { row.set({ done: pick(2) === 1 }); return; }
  const note = !locked && isUnsaved(state.entries[key]) ? state.entries[key]?.pending.note : undefined;
  if (note !== undefined) { w.chosen.set(key, note); w.retriedNotes.add(note); row.retry(); }
};

const stepWorld = async (w: World, action: number, pick: (n: number) => number) => {
  if (action <= 2 || action === 11) { typeAction(w, action, pick); return; }
  if (action === 3) { w.store.suspend(); return; }
  if (action === 4) { w.rev.current += 1; w.store.show(days[pick(days.length)]!); return; }
  if (action === 5) { w.rev.current += 1; w.store.select(days[pick(days.length)]!); return; }
  if (action === 6) { settlePut(w, pick); return; }
  if (action === 7) { await vi.advanceTimersByTimeAsync(600); return; }
  if (action === 8) {
    const delKey = taskKey(days[pick(days.length)]!, baseTask.id);
    if (w.server.get(delKey)?.note === w.chosen.get(delKey)) w.chosen.delete(delKey);
    w.server.delete(delKey); return;
  }
  if (action === 9) { startParentEdit(w, pick); return; }
  await settleParent(w, pick);
};

const checkOneEntry = (key: string, entry: ReturnType<World['store']['snapshot']>['entries'][string], state: ReturnType<World['store']['snapshot']>, items: ReturnType<typeof unsavedItems>, ctx: string) => {
  const msg = saveMessage(entry);
  if (msg === '没保存。') {
    expect(isUnsaved(entry), `${ctx} card says 没保存 without retry for ${key}`).toBe(true);
    expect(entry.day === state.day || items.some((i) => i.kind === 'failed' && i.key === key), `${ctx} missing banner for ${key}`).toBe(true);
  }
  if (msg === '正在保存…') expect(Boolean(entry.sent || hasSaveableChanges(entry)), `${ctx} false 正在保存 for ${key}`).toBe(true);
  if (msg === '已保存') expect(hasInvalidMinutes(entry), `${ctx} 已保存 with invalid minutes for ${key}`).toBe(false);
  const openOnly = !entry.sent && Boolean(entry.held.note?.startsWith('composition')) && !hasSaveableChanges(entry);
  expect(openOnly && msg === '正在保存…', `${ctx} 正在保存 for open syllable only on ${key}`).toBe(false);
};

const checkPutAndChosen = (w: World, state: ReturnType<World['store']['snapshot']>, items: ReturnType<typeof unsavedItems>, ctx: string) => {
  w.puts.forEach(({ patch: { note } }) => {
    const bad = note !== undefined && !w.retriedNotes.has(note) && openSyllables.some((s) => note.endsWith(s) && !phrases.some((p) => p === note));
    expect(bad, `${ctx} sent open syllable ${String(note)}`).toBe(false);
  });
  for (const [key, text] of w.chosen) {
    const [day] = key.split('/') as [string];
    const entry = state.entries[key];
    const kept = w.server.get(key)?.note === text || w.puts.some((p) => taskKey(p.day, p.id) === key && p.patch.note === text)
      || dayTasks(state, day).some((t) => t.id === baseTask.id && t.note.startsWith(text))
      || items.some((i) => i.key === key) || entry?.status === 'gone-note' || entry?.status === 'failed' || w.seenGone.has(key);
    expect(kept, `${ctx} lost chosen text ${text} on ${key}`).toBe(true);
  }
};

const checkInvariants = (w: World, seed: number, step: number) => {
  const state = w.store.snapshot();
  const items = unsavedItems(state);
  const ctx = `seed ${seed} step ${step}`;
  Object.entries(state.entries).forEach(([key, entry]) => checkOneEntry(key, entry, state, items, ctx));
  checkPutAndChosen(w, state, items, ctx);
  for (const [key, detail] of w.expectedParents) {
    const kept = w.parentFlights.some((f) => f.key === key && f.detail === detail)
      || (state.parentNotices ?? []).some((n) => n.key === key && n.draft.detail === detail);
    expect(kept, `${ctx} lost parent draft ${key}=${detail}`).toBe(true);
  }
};

afterEach(() => { vi.useRealTimers(); });

it('keeps IME chosen texts, hidden refusals, date changes and parent notices truthful across 120 seeded histories',
  async () => {
    vi.useFakeTimers();
    for (const seed of Array.from({ length: 120 }, (_, i) => 162_200 + i)) {
      const pick = rng(seed);
      const w = createWorld();
      for (const step of Array.from({ length: 30 }, (_, i) => i)) {
        await stepWorld(w, pick(12), pick);
        await Promise.resolve();
        await Promise.resolve();
        checkInvariants(w, seed, step);
      }
    }
  }, 20_000);
