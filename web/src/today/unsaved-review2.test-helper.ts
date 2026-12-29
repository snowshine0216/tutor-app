import { expect } from 'vitest';
import { TaskRequestError, type Patch, type Task, type Week } from './api';
import { deferred, task as baseTask } from './fixtures.test-helper';
import type { FormDraft } from './form';
import { isUnsaved } from './saving';
import { createTodayStore } from './store';
import { isFormDirty, unsavedItems } from './unsaved';
import type { ParentTasks } from './useParentTasks';
import { dayTasks, saveMessage } from './view';
import { taskKey } from './writes';

export const days = ['2026-12-28', '2026-12-29', '2026-12-30'] as const;
const phrases = ['今天', '今天我和', '今天我和妈妈', '今天我和妈妈去公园'] as const;
const openSyllables = ['jin', 'wo', 'ma', 'ta'] as const;

type PutCall = { day: string; id: string; patch: Patch; gate: ReturnType<typeof deferred<Task>> };
export type ParentFlight = {
  key: string; text: string; day: string; isEdit: boolean; sent: boolean; finished: boolean;
  gate: ReturnType<typeof deferred<Response>>; done: Promise<void>;
};
type OpenDraft = { day: string; isEdit: boolean; key?: string; draft: FormDraft; refused: boolean };
type TimerTracker = { map: Map<unknown, string>; withKey: <T>(key: string, fn: () => T) => T; restore: () => void };
export type World = {
  store: ReturnType<typeof createTodayStore>; server: Map<string, Task>; puts: PutCall[]; timers: TimerTracker;
  chosen: Map<string, string>; seenGone: Set<string>;
  parent: { render: () => ParentTasks; unmount: () => void };
  openDraft?: OpenDraft; parentFlights: ParentFlight[];
  expectedParents: Map<string, { text: string; isEdit: boolean }>; retriedNotes: Set<string>; seq: number;
};

export const rng = (seed: number) => {
  const s = { n: seed };
  return (max: number) => { s.n = (Math.imul(s.n, 1664525) + 1013904223) >>> 0; return Math.floor(s.n / 2 ** 32 * max); };
};

export const makeTimerTracker = (): TimerTracker => {
  const map = new Map<unknown, string>();
  const current = { key: '' };
  const origSet = globalThis.setTimeout;
  const origClear = globalThis.clearTimeout;
  globalThis.setTimeout = Object.assign((fn: TimerHandler, ms?: number, ...args: unknown[]) => {
    const key = current.key;
    const holder: { id?: unknown } = {};
    holder.id = origSet(() => { map.delete(holder.id); if (typeof fn === 'function') fn(...args); }, ms);
    if (key) map.set(holder.id, key);
    return holder.id as ReturnType<typeof setTimeout>;
  }, origSet);
  globalThis.clearTimeout = ((id?: ReturnType<typeof setTimeout>) => { map.delete(id); origClear(id); }) as typeof clearTimeout;
  return {
    map,
    withKey: <T,>(key: string, fn: () => T) => { const prev = current.key; current.key = key; try { return fn(); } finally { current.key = prev; } },
    restore: () => { globalThis.setTimeout = origSet; globalThis.clearTimeout = origClear; },
  };
};

const makeWeek = (server: Map<string, Task>): Week => ({
  days: days.map((day) => { const row = server.get(taskKey(day, baseTask.id)); return { day, tasks: row ? [row] : [] }; }),
});

export const createWorld = (mount: (store: ReturnType<typeof createTodayStore>) => World['parent'], timers: TimerTracker): World => {
  const server = new Map<string, Task>(days.map((d) => [taskKey(d, baseTask.id), { ...baseTask }]));
  const world: World = {
    store: undefined as unknown as World['store'], server, puts: [], timers,
    chosen: new Map(), seenGone: new Set(), parent: undefined as unknown as World['parent'],
    parentFlights: [], expectedParents: new Map(), retriedNotes: new Set(), seq: 0,
  };
  const put = (id: string, day: string, patch: Patch) => {
    const gate = deferred<Task>();
    world.puts.push({ day, id, patch, gate });
    return gate.promise;
  };
  world.store = createTodayStore({ get: async () => makeWeek(world.server), put }, days[0]);
  world.store.show(days[0]);
  world.parent = mount(world.store);
  world.parent.render();
  return world;
};

export const settlePut = (w: World, pick: (n: number) => number) => {
  if (!w.puts.length) return;
  const [call] = w.puts.splice(pick(w.puts.length), 1);
  const key = taskKey(call!.day, call!.id);
  const row = w.server.get(key);
  const mode = pick(3);
  if (!row || mode === 2) {
    const state = w.store.snapshot();
    if (state.visible && state.day === call!.day) w.seenGone.add(key);
    call!.gate.reject(new TaskRequestError(pick(2) ? 404 : 409));
    return;
  }
  if (mode === 1) { call!.gate.reject(new TaskRequestError(500)); return; }
  const updated = { ...row, ...call!.patch };
  w.server.set(key, updated);
  call!.gate.resolve(updated);
};

export const typeAction = (w: World, action: number, pick: (n: number) => number) => {
  const state = w.store.snapshot();
  const key = taskKey(state.day, baseTask.id);
  const row = w.store.actions(state.day, baseTask);
  const locked = state.lockedIds?.has(baseTask.id) === true;
  const alive = !locked && state.entries[key]?.status !== 'gone' && state.entries[key]?.status !== 'gone-note';
  w.timers.withKey(key, () => {
    if (action === 0 && alive) { const text = phrases[pick(phrases.length)]!; row.type('note', text); w.chosen.set(key, text); return; }
    if (action === 1 && alive) {
      const base = w.chosen.get(key) ?? w.server.get(key)?.note ?? '';
      row.compose('note'); row.type('note', base + openSyllables[pick(openSyllables.length)]!, true); return;
    }
    if (action === 2 && alive) { row.set({ done: pick(2) === 1 }); return; }
    const note = !locked && isUnsaved(state.entries[key]) ? state.entries[key]?.pending.note : undefined;
    if (note !== undefined) { w.chosen.set(key, note); w.retriedNotes.add(note); row.retry(); }
  });
};

const checkEntriesAndPuts = (w: World, state: ReturnType<World['store']['snapshot']>, items: ReturnType<typeof unsavedItems>, ctx: string) => {
  for (const [key, entry] of Object.entries(state.entries)) {
    const msg = saveMessage(entry);
    if (msg === '没保存。') {
      expect(isUnsaved(entry), `${ctx} card says 没保存 without retry for ${key}`).toBe(true);
      expect(entry.day === state.day || items.some((i) => i.kind === 'failed' && i.key === key), `${ctx} missing banner for ${key}`).toBe(true);
    }
    if (msg === '正在保存…') {
      const openPut = w.puts.some((p) => taskKey(p.day, p.id) === key);
      expect(openPut || [...w.timers.map.values()].includes(key), `${ctx} false 正在保存 for ${key}`).toBe(true);
    }
  }
  w.puts.forEach(({ patch: { note } }) => {
    const bad = note !== undefined && !w.retriedNotes.has(note) && openSyllables.some((s) => note.endsWith(s) && !phrases.some((p) => p === note));
    expect(bad, `${ctx} sent open syllable ${String(note)}`).toBe(false);
  });
};

const checkParents = (w: World, state: ReturnType<World['store']['snapshot']>, ctx: string) => {
  const editor = w.parent.render().editor;
  for (const [key, expected] of w.expectedParents) {
    const open = Boolean(editor && w.openDraft?.key === key && (expected.isEdit ? w.openDraft.draft.detail : w.openDraft.draft.title) === expected.text);
    const inFlight = w.parentFlights.some((f) => f.key === key && f.text === expected.text);
    const noticed = (state.parentNotices ?? []).some((n) => n.key === key && (expected.isEdit ? n.draft.detail : n.draft.title) === expected.text);
    expect(open || inFlight || noticed, `${ctx} lost parent draft ${key}=${expected.text}`).toBe(true);
  }
  if (w.openDraft && !w.openDraft.refused && isFormDirty(w.openDraft.draft, w.openDraft.day, w.openDraft.isEdit ? baseTask : undefined)) {
    expect(Boolean(editor), `${ctx} dirty parent draft lost editor without autoDay`).toBe(true);
  }
};

export const checkInvariants = (w: World, seed: number, step: number) => {
  const state = w.store.snapshot();
  const items = unsavedItems(state);
  const ctx = `seed ${seed} step ${step}`;
  checkEntriesAndPuts(w, state, items, ctx);
  for (const [key, text] of w.chosen) {
    const [day] = key.split('/') as [string];
    const entry = state.entries[key];
    const kept = w.server.get(key)?.note === text || w.puts.some((p) => taskKey(p.day, p.id) === key && p.patch.note === text)
      || dayTasks(state, day).some((t) => t.id === baseTask.id && t.note.startsWith(text))
      || items.some((i) => i.key === key) || entry?.status === 'gone-note' || entry?.status === 'failed' || w.seenGone.has(key);
    expect(kept, `${ctx} lost chosen text ${text} on ${key}`).toBe(true);
  }
  checkParents(w, state, ctx);
};
