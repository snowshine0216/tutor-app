import { TaskRequestError, type Patch, type Task, type TaskPhoto, type Week } from './api';
import type { FormRequest } from './form';

export const DAYS = ['2026-12-28', '2026-12-29', '2027-01-04'] as const;
const BASE_IDS = ['t1', 't2'] as const;
const BASE: Task = {
  id: 't1', title: '口算', subject: 'math', detail: '', repeat: 'daily',
  weekdays: [], startDay: DAYS[0], endDay: null, done: false, minutes: null, difficulty: null, note: '', photos: [],
};

export type Picked = { name: string; day: string; taskId: string; title: string; full?: boolean };
export type Sim = {
  server: Map<string, Task>;
  queue: (() => void)[];
  faults: boolean;
  pick: (n: number) => number;
  seq: number;
  nextId: number;
  inFlight: Set<string>;
  picked: Picked[];
  removedPhotos: Set<string>;
  dismissed: Set<string>;
  parentRunning: boolean;
};

export const keyOf = (day: string, id: string) => `${day}/${id}`;
export const photoName = (day: string, id: string, n: number) => `${day}-${id}-${n}.jpg`;

const rng = (seed: number) => {
  const s = { v: seed };
  return (n: number) => {
    s.v = (Math.imul(1664525, s.v) + 1013904223) >>> 0;
    return Math.floor((s.v / 2 ** 32) * n);
  };
};

export const makeSim = (seed: number): Sim => ({
  server: new Map(DAYS.flatMap((d) => BASE_IDS.map((id) => [
    keyOf(d, id), { ...BASE, id, title: id === 't1' ? '口算' : '背诵', photos: [] },
  ] as const))),
  queue: [], faults: true, pick: rng(seed), seq: 0, nextId: 3,
  inFlight: new Set(), picked: [], removedPhotos: new Set(), dismissed: new Set(),
  parentRunning: false,
});

const cloneWeek = (sim: Sim, from: string, to: string): Week => ({
  days: DAYS.filter((d) => d >= from && d <= to).map((d) => ({
    day: d,
    tasks: [...sim.server.entries()]
      .filter(([key]) => key.startsWith(`${d}/`))
      .map(([, row]) => ({ ...row, photos: [...(row.photos ?? [])] })),
  })),
});

export const enqueue = <T,>(sim: Sim, run: () => T | never) => new Promise<T>((resolve, reject) => {
  const task = () => {
    try { resolve(run()); }
    catch (error) { reject(error); }
  };
  const at = sim.pick(sim.queue.length + 1);
  sim.queue = [...sim.queue.slice(0, at), task, ...sim.queue.slice(at)];
});

const applyUpload = (sim: Sim, id: string, day: string, image: string) => {
  const row = sim.server.get(keyOf(day, id));
  if (!row) throw new TaskRequestError(409, 'not_on_day');
  const existing = row.photos ?? [];
  const has = existing.some((p) => p.name === image);
  if (!has && existing.length >= 6) throw new TaskRequestError(409, 'too_many_photos');
  const photos = has ? existing : [...existing, { name: image, url: `/api/photos/${image}` }];
  sim.server.set(keyOf(day, id), { ...row, photos });
  return { photos: [...photos] };
};

const applyDelete = (sim: Sim, id: string, day: string, name: string) => {
  const row = sim.server.get(keyOf(day, id));
  if (!row) throw new TaskRequestError(404, 'not_on_day');
  const existing = row.photos ?? [];
  if (!existing.some((p) => p.name === name)) throw new TaskRequestError(404, 'photo_not_found');
  const photos = existing.filter((p) => p.name !== name);
  sim.server.set(keyOf(day, id), { ...row, photos });
  return { photos: [...photos] };
};

const maybeFault = <T,>(sim: Sim, apply: () => T, lostApply: boolean) => {
  if (!sim.faults) return apply();
  const roll = sim.pick(6);
  if (roll === 0) throw new TaskRequestError(500);
  if (roll === 1 && lostApply) { apply(); throw new TaskRequestError(0); }
  return apply();
};

export const buildApi = (sim: Sim) => ({
  get: (from: string, to: string) => enqueue(sim, () => cloneWeek(sim, from, to)),
  put: (id: string, day: string, patch: Patch) => enqueue(sim, () => maybeFault(sim, () => {
    const row = sim.server.get(keyOf(day, id));
    if (!row) throw new TaskRequestError(409, 'not_on_day');
    const next = { ...row, ...patch, photos: [...(row.photos ?? [])] };
    sim.server.set(keyOf(day, id), next);
    return next;
  }, true)),
  postPhoto: (id: string, day: string, image: string) => enqueue(sim, () => maybeFault(sim, () => applyUpload(sim, id, day, image), true)),
  deletePhoto: (id: string, day: string, name: string) => enqueue(sim, () => maybeFault(sim, () => applyDelete(sim, id, day, name), true)),
  shrink: async (file: File) => ({ base64: file.name, mime: 'image/jpeg', dataUrl: `data:image/jpeg;base64,${file.name}` }),
});

export const applyParentEdit = (sim: Sim, req: FormRequest): { id: string } => {
  const match = req.url.match(/\/api\/tasks\/([^/]+)/);
  const oldId = match?.[1] ?? '';
  const payload = req.payload as { day: string; scope: 'day' | 'onward'; title: string };
  const newId = `t${sim.nextId}`;
  sim.nextId += 1;
  for (const d of DAYS) {
    const hit = payload.scope === 'day' ? d === payload.day : d >= payload.day;
    const oldKey = keyOf(d, oldId);
    const row = sim.server.get(oldKey);
    if (!hit || !row) continue;
    sim.server.delete(oldKey);
    sim.server.set(keyOf(d, newId), { ...row, id: newId, title: payload.title });
  }
  return { id: newId };
};

export const serverDeleteTask = (sim: Sim, day: string, id: string, scope: 'day' | 'onward') => {
  for (const d of DAYS) {
    const hit = scope === 'day' ? d === day : d >= day;
    const k = keyOf(d, id);
    const row = sim.server.get(k);
    if (!hit || !row) continue;
    (row.photos ?? []).forEach((p: TaskPhoto) => sim.removedPhotos.add(p.name));
    sim.server.delete(k);
  }
};

export const pop = async (sim: Sim) => {
  const [head, ...rest] = sim.queue;
  if (!head) return;
  sim.queue = rest;
  head();
  await Promise.resolve();
  await Promise.resolve();
};

export const drain = async (sim: Sim) => {
  for (let pass = 0; pass < 40; pass += 1) {
    while (sim.queue.length) await pop(sim);
    await Promise.resolve();
    await Promise.resolve();
    if (!sim.queue.length) break;
  }
};
