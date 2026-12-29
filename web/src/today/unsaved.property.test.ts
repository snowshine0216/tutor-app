import { expect, it } from 'vitest';
import { TaskRequestError, type Fields, type Patch, type Task, type Week } from './api';
import { deferred, task as baseTask } from './fixtures.test-helper';
import { buildRequest, formFor } from './form';
import { submitParentSave } from './parent-submit';
import { createTodayStore } from './store';
import { unsavedItems } from './unsaved';
import { dayTasks } from './view';
import { taskKey } from './writes';

const days = ['2026-12-28', '2026-12-29'] as const;
const fields = ['done', 'minutes', 'difficulty', 'note'] as const;
type Field = (typeof fields)[number];
type PutCall = { day: string; id: string; patch: Patch; gate: ReturnType<typeof deferred<Task>> };
type GetCall = { gate: ReturnType<typeof deferred<Week>> };
type Typed = { value: Fields[Field]; seenGone?: boolean };
type ParentFlight = { key: string; title: string; gate: ReturnType<typeof deferred<{ id?: string }>>; done: Promise<void> };
type World = {
  store: ReturnType<typeof createTodayStore>; server: Map<string, Task>;
  puts: readonly PutCall[]; gets: readonly GetCall[];
  typed: Map<string, Typed>; parents: readonly ParentFlight[];
  parentTyped: Set<string>; rev: { current: number };
};
const rng = (seed: number) => {
  const s = { n: seed };
  return (max: number) => { s.n = (Math.imul(s.n, 1664525) + 1013904223) >>> 0; return Math.floor(s.n / 2 ** 32 * max); };
};
const removeAt = <T,>(items: readonly T[], index: number) => items.filter((_, i) => i !== index);
const createWorld = (): World => {
  const server = new Map<string, Task>(days.map((d) => [taskKey(d, baseTask.id), { ...baseTask }]));
  const box = { puts: [] as readonly PutCall[], gets: [] as readonly GetCall[] };
  const get = () => { const gate = deferred<Week>(); box.gets = [...box.gets, { gate }]; return gate.promise; };
  const put = (id: string, day: string, patch: Patch) => {
    const gate = deferred<Task>(); box.puts = [...box.puts, { day, id, patch, gate }]; return gate.promise;
  };
  const store = createTodayStore({ get, put }, days[0]);
  store.show(days[0]);
  return {
    store, server, typed: new Map(), parents: [], parentTyped: new Set(), rev: { current: 0 },
    get puts() { return box.puts; }, set puts(next) { box.puts = next; },
    get gets() { return box.gets; }, set gets(next) { box.gets = next; },
  };
};
const weekFromServer = (server: Map<string, Task>): Week => ({
  days: days.map((day) => { const row = server.get(taskKey(day, baseTask.id)); return { day, tasks: row ? [row] : [] }; }),
});
const values: Record<Field, readonly Fields[Field][]> = {
  done: [false, true], minutes: [null, 10, 20, 45], difficulty: [null, 'easy', 'right', 'hard'], note: ['', '甲', '乙'],
};
const patchValue = (w: World, day: string, field: Field, pick: (n: number) => number) => {
  const state = w.store.snapshot();
  const visible = dayTasks(state, day).find((t) => t.id === baseTask.id);
  if (!visible || (state.entries[taskKey(day, baseTask.id)]?.status === 'gone-note' && field !== 'note')) return;
  const value = values[field][pick(values[field].length)]!;
  w.store.actions(day, visible).set({ [field]: value } as Patch);
  w.typed.set(`${day}/${baseTask.id}/${field}`, { value });
};
const markSeenGone = (w: World, day: string, key: string) => {
  const state = w.store.snapshot();
  if (!state.visible || state.day !== day) return;
  for (const f of ['done', 'minutes', 'difficulty'] as const) {
    const rec = w.typed.get(`${key}/${f}`);
    if (rec) w.typed.set(`${key}/${f}`, { ...rec, seenGone: true });
  }
};
const settlePut = (w: World, pick: (n: number) => number) => {
  if (!w.puts.length) return;
  const index = pick(w.puts.length);
  const call = w.puts[index]!;
  w.puts = removeAt(w.puts, index);
  const key = taskKey(call.day, call.id);
  const row = w.server.get(key);
  const mode = pick(3);
  if (!row || mode === 2) { markSeenGone(w, call.day, key); call.gate.reject(new TaskRequestError(pick(2) ? 404 : 409)); return; }
  if (mode === 1) { call.gate.reject(new TaskRequestError(500)); return; }
  const updated = { ...row, ...call.patch };
  w.server.set(key, updated);
  call.gate.resolve(updated);
};
const settleGet = (w: World, pick: (n: number) => number) => {
  if (!w.gets.length) return;
  const index = pick(w.gets.length);
  const call = w.gets[index]!;
  w.gets = removeAt(w.gets, index);
  if (pick(4) === 0) call.gate.reject(new TaskRequestError(500));
  else call.gate.resolve(weekFromServer(w.server));
};
const startParent = (w: World, day: string, id: number) => {
  const title = `家长任务${id}`;
  const draft = { ...formFor(day), title };
  const gate = deferred<{ id?: string }>();
  const key = `p-${id}`;
  const access = {
    running: { current: false }, revision: w.rev, mounted: { current: true },
    setBusy: () => undefined, setFeedback: () => undefined, close: () => undefined, store: w.store,
  };
  const done = submitParentSave(access, { key, day, request: buildRequest(draft, day).request!, deleting: false, draft }, () => gate.promise);
  w.rev.current += 1;
  w.parents = [...w.parents, { key, title, gate, done }];
  w.parentTyped.add(title);
};
const settleParent = async (w: World, pick: (n: number) => number) => {
  if (!w.parents.length) return;
  const index = pick(w.parents.length);
  const flight = w.parents[index]!;
  w.parents = removeAt(w.parents, index);
  if (pick(2)) { flight.gate.reject(new TaskRequestError(500)); await flight.done; return; }
  w.parentTyped.delete(flight.title);
  flight.gate.resolve({ id: flight.key });
  await flight.done;
};
const labelFor = (field: Field, value: Fields[Field]) => {
  if (field === 'done') return value ? '做完了' : '没做完';
  if (field === 'minutes') return value === null ? '清空了用时' : `${value} 分钟`;
  const names = { easy: '简单', right: '刚好', hard: '有点难' } as const;
  return field === 'difficulty' ? (value === null ? '清空了难度' : names[value as keyof typeof names]) : String(value);
};
const accounted = (w: World, day: string, field: Field, rec: Typed) => {
  const state = w.store.snapshot();
  const key = taskKey(day, baseTask.id);
  const items = unsavedItems(state);
  const onServer = w.server.get(key)?.[field] === rec.value;
  const onWay = w.puts.some((p) => p.day === day && p.id === baseTask.id && field in p.patch && p.patch[field] === rec.value);
  const onCard = dayTasks(state, day).some((t) => t.id === baseTask.id && t[field] === rec.value);
  const namedFailed = items.some((i) => i.kind === 'failed' && i.key === key);
  const namedNote = field === 'note' && (items.some((i) => i.kind === 'gone-note' && i.key === key) || rec.value === '');
  const namedGone = field !== 'note' && (rec.seenGone || items.some((i) => i.kind === 'gone-record' && i.key === key && i.detail.includes(labelFor(field, rec.value))));
  return onServer || onWay || onCard || namedFailed || namedNote || namedGone;
};
const assertAll = (w: World, seed: number, step: number) => {
  const items = unsavedItems(w.store.snapshot());
  for (const [k, rec] of w.typed) {
    const [day, , field] = k.split('/') as [string, string, Field];
    expect(accounted(w, day, field, rec), `seed ${seed} step ${step} lost ${k}=${String(rec.value)}`).toBe(true);
  }
  for (const title of w.parentTyped) {
    expect(w.parents.some((p) => p.title === title) || items.some((i) => i.kind === 'parent' && i.text.includes(`「${title}」`)),
      `seed ${seed} step ${step} lost parent ${title}`).toBe(true);
  }
};
const stepWorld = async (w: World, action: number, day: string, step: number, pick: (n: number) => number) => {
  if (action < 4) patchValue(w, w.store.snapshot().day, fields[action]!, pick);
  else if (action === 4) { w.rev.current += 1; w.store.select(day); }
  else if (action === 5) { w.rev.current += 1; w.store.leave(); w.store.show(day); }
  else if (action === 6) settlePut(w, pick);
  else if (action === 7) settleGet(w, pick);
  else if (action === 8) w.server.delete(taskKey(day, baseTask.id));
  else if (w.parents.length && pick(2)) await settleParent(w, pick);
  else startParent(w, day, step);
};
const runHistory = async (seed: number) => {
  const pick = rng(seed);
  const w = createWorld();
  for (const step of Array.from({ length: 30 }, (_, i) => i)) {
    await stepWorld(w, pick(10), days[pick(2)]!, step, pick);
    await Promise.resolve();
    await Promise.resolve();
    assertAll(w, seed, step);
  }
};
it('keeps every typed value on the server, in flight, on its card, or named in an unsaved message across 120 seeded two-device histories', async () => {
  for (const seed of Array.from({ length: 120 }, (_, i) => 162_100 + i)) await runHistory(seed);
}, 15_000);
