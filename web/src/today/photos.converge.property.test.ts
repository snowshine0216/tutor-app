import { expect, it } from 'vitest';
import { TaskRequestError, type Patch, type Task, type TaskPhoto, type Week } from './api';
import { createTodayStore } from './store';
import { dayTasks } from './view';

const DAYS = ['2026-12-28', '2026-12-29', '2027-01-04'] as const;
const IDS = ['t1', 't2'] as const;
const BASE: Task = {
  id: 't1', title: '口算', subject: 'math', detail: '', repeat: 'daily',
  weekdays: [], startDay: DAYS[0], endDay: null, done: false, minutes: null, difficulty: null, note: '', photos: [],
};
type Slot = { done: boolean; note: string; photos: TaskPhoto[] };
type Sim = { server: Map<string, Slot>; queue: (() => void)[]; faults: boolean; pick: (n: number) => number; seq: number };

const rng = (seed: number) => {
  const s = { v: seed };
  return (n: number) => {
    s.v = (Math.imul(1664525, s.v) + 1013904223) >>> 0;
    return Math.floor((s.v / 2 ** 32) * n);
  };
};
const keyOf = (day: string, id: string) => `${day}/${id}`;
const photoName = (day: string, id: string, n: number) => `${day}-${id}-${n}.jpg`;

const makeSim = (seed: number): Sim => ({
  server: new Map(DAYS.flatMap((d) => IDS.map((id) => [keyOf(d, id), { done: false, note: '', photos: [] }] as const))),
  queue: [], faults: true, pick: rng(seed), seq: 0,
});

const cloneWeek = (sim: Sim, from: string, to: string): Week => ({
  days: DAYS.filter((d) => d >= from && d <= to).map((d) => ({
    day: d,
    tasks: IDS.map((id) => {
      const slot = sim.server.get(keyOf(d, id))!;
      return { ...BASE, id, done: slot.done, note: slot.note, photos: [...slot.photos] };
    }),
  })),
});

const enqueue = <T,>(sim: Sim, apply: () => T, failCode?: number) => new Promise<T>((resolve, reject) => {
  const run = () => {
    if (failCode !== undefined) { reject(new TaskRequestError(failCode)); return; }
    resolve(apply());
  };
  const at = sim.pick(sim.queue.length + 1);
  sim.queue = [...sim.queue.slice(0, at), run, ...sim.queue.slice(at)];
});

const photoApi = (sim: Sim) => ({
  postPhoto: (id: string, day: string, image: string) => enqueue(sim, () => {
    const slot = sim.server.get(keyOf(day, id))!;
    const out = { name: image, url: `/api/photos/${image}` };
    const photos = slot.photos.some((p) => p.name === image) ? slot.photos : [...slot.photos, out].slice(0, 6);
    sim.server.set(keyOf(day, id), { ...slot, photos });
    return { photos: [...photos] };
  }, sim.faults && sim.pick(4) === 0 ? 500 : undefined),
  deletePhoto: (id: string, day: string, name: string) => enqueue(sim, () => {
    const slot = sim.server.get(keyOf(day, id))!;
    const photos = slot.photos.filter((p) => p.name !== name);
    sim.server.set(keyOf(day, id), { ...slot, photos });
    return { photos: [...photos] };
  }, sim.faults && sim.pick(4) === 0 ? 500 : undefined),
  shrink: async (file: File) => ({ base64: file.name, mime: 'image/jpeg', dataUrl: `data:image/jpeg;base64,${file.name}` }),
});

const buildApi = (sim: Sim) => ({
  get: (from: string, to: string) => enqueue(sim, () => cloneWeek(sim, from, to)),
  put: (id: string, day: string, patch: Patch) => enqueue(sim, () => {
    const slot = sim.server.get(keyOf(day, id))!;
    const next = { ...slot, ...(patch.done !== undefined ? { done: patch.done } : {}), ...(patch.note !== undefined ? { note: patch.note } : {}) };
    sim.server.set(keyOf(day, id), next);
    return { ...BASE, id, done: next.done, note: next.note, photos: [...next.photos] };
  }, sim.faults && sim.pick(5) === 0 ? 500 : undefined),
  ...photoApi(sim),
});

const pop = async (sim: Sim) => {
  const [head, ...rest] = sim.queue;
  if (!head) return;
  sim.queue = rest;
  head();
  await Promise.resolve();
  await Promise.resolve();
};

const drain = async (sim: Sim) => {
  for (let pass = 0; pass < 40 && sim.queue.length; pass += 1) {
    while (sim.queue.length) await pop(sim);
    await Promise.resolve();
  }
};

const assertNoCrossTalk = (store: ReturnType<typeof createTodayStore>, seed: number) => {
  for (const d of DAYS) {
    for (const row of dayTasks(store.snapshot(), d)) {
      for (const p of row.photos ?? []) {
        expect(p.name.startsWith(`${d}-${row.id}-`), `seed ${seed}: ${p.name} on ${d}/${row.id}`).toBe(true);
      }
    }
  }
};

const appendExternalPhoto = (sim: Sim, d: string, id: string) => {
  const slot = sim.server.get(keyOf(d, id))!;
  if (slot.photos.length >= 6) return;
  sim.seq += 1;
  sim.server.set(keyOf(d, id), { ...slot, photos: [...slot.photos, { name: photoName(d, id, sim.seq), url: `/api/photos/${sim.seq}` }] });
};

const stepSim = async (sim: Sim, store: ReturnType<typeof createTodayStore>, i: number) => {
  const d = DAYS[sim.pick(DAYS.length)]!;
  const id = IDS[sim.pick(IDS.length)]!;
  const task = { ...BASE, id };
  const act = sim.pick(8);
  if (act === 0) store.actions(d, task).set({ done: Boolean(sim.pick(2)) });
  else if (act === 1) { const r = store.actions(d, task); r.type('note', `n${i}`); r.flush('note'); }
  else if (act === 2) { sim.seq += 1; void store.photoActions(d, task).pick(new File(['x'], photoName(d, id, sim.seq))); }
  else if (act === 3) { const first = sim.server.get(keyOf(d, id))!.photos[0]; if (first) void store.photoActions(d, task).remove(first.name); }
  else if (act === 4) store.select(d);
  else if (act === 5) { store.leave(); store.show(d); }
  else if (act === 6) appendExternalPhoto(sim, d, id);
  else await pop(sim);
};

const settleAndCheck = async (sim: Sim, store: ReturnType<typeof createTodayStore>, seed: number) => {
  sim.faults = false;
  await drain(sim);
  for (const d of DAYS) for (const id of IDS) store.actions(d, { ...BASE, id }).retry();
  await drain(sim);
  for (const d of DAYS) {
    store.select(d);
    store.refresh();
    await drain(sim);
    for (const id of IDS) {
      const shown = dayTasks(store.snapshot(), d).find((t) => t.id === id);
      const expected = sim.server.get(keyOf(d, id))!;
      expect(shown?.done, `seed ${seed} ${d}/${id} done`).toBe(expected.done);
      expect(shown?.note, `seed ${seed} ${d}/${id} note`).toBe(expected.note);
      expect(shown?.photos, `seed ${seed} ${d}/${id} photos`).toEqual(expected.photos);
    }
  }
  assertNoCrossTalk(store, seed);
};

const runHistory = async (seed: number) => {
  const sim = makeSim(seed);
  const store = createTodayStore(buildApi(sim), DAYS[0]);
  store.show(DAYS[0]);
  for (let i = 0; i < 24; i += 1) {
    await stepSim(sim, store, i);
    assertNoCrossTalk(store, seed);
  }
  await settleAndCheck(sim, store, seed);
};

it('converges photos and fields across 300 seeded histories with week loads in between', { meta: { guards: ['R391.37'] }, timeout: 10000 }, async () => {
  for (let i = 0; i < 300; i += 1) await runHistory(163_000 + i);
});
