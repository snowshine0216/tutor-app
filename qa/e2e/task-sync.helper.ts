import type { FastifyInstance } from 'fastify';
import { TaskRequestError, type Difficulty, type Patch, type Task, type TaskPutReply, type Week } from '../../web/src/today/api';
import type { WriteMeta } from '../../web/src/today/write-meta';

type TodaySnapshotLike = {
  entries: Readonly<Record<string, { status: string; base: Task; pending: Patch }>>;
  weeks: Readonly<Record<string, { load: string; data?: Week }>>;
};
type WriteActionsLike = {
  set: (patch: Patch) => void;
  type: (field: 'minutes' | 'note', value: string, composing?: boolean) => void;
  flush: (field?: 'minutes' | 'note') => void;
  retry: () => void;
};
type TodayStoreLike = {
  show: (today: string) => void;
  suspend: () => void;
  retryLoad: () => void;
  snapshot: () => TodaySnapshotLike;
  actions: (day: string, task: Task) => WriteActionsLike;
};
export type CreateTodayStoreFn = (
  api: {
    get: (from: string, to: string) => Promise<Week>;
    put: (id: string, day: string, patch: Patch, meta?: WriteMeta) => Promise<TaskPutReply>;
    makeMeta?: (baseNote?: string) => WriteMeta;
  },
  first: string,
) => TodayStoreLike;
export type WebSyncMods = {
  createStore: CreateTodayStoreFn;
  dayTasks: (state: TodaySnapshotLike, day: string) => Task[];
  taskKey: (day: string, id: string) => string;
};

// Runtime URL avoids pulling web DOM types (via today/photo-state.ts) into qa's Node-only tsc.
export const loadWebSyncMods = async (): Promise<WebSyncMods> => {
  const [storeMod, viewMod, writesMod] = await Promise.all([
    import(new URL('../../web/src/today/store.ts', import.meta.url).href),
    import(new URL('../../web/src/today/view.ts', import.meta.url).href),
    import(new URL('../../web/src/today/writes.ts', import.meta.url).href),
  ]);
  return { createStore: storeMod.createTodayStore, dayTasks: viewMod.dayTasks, taskKey: writesMod.taskKey };
};

export const SYNC_DAY = '2026-12-28';
export type SimpleField = 'done' | 'minutes' | 'difficulty';

export const rng = (seed: number) => {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    const t = Math.imul(s ^ (s >>> 15), 1 | s);
    return (((t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t) >>> 0) / 4294967296;
  };
};

export type NetJob = { dev: number; kind: 'get' | 'put'; dead?: boolean; run: () => Promise<void> };
export type Device = {
  dev: number;
  writer: string;
  seqRef: { value: number };
  store: TodayStoreLike;
};
export type World = {
  app: FastifyInstance;
  taskId: string;
  rand: () => number;
  net: NetJob[];
  marks: string[];
  markSeq: number;
  mods: WebSyncMods;
  maxReached: Map<string, Partial<Record<SimpleField, { seq: number; value: unknown }>>>;
  lastAppliedOwner: Partial<Record<SimpleField, { writer: string; seq: number; value: unknown }>>;
  baseTask: () => Promise<Task>;
  reload: (d: Device) => void;
};

export const countMark = (text: string, mark: string): number =>
  text ? text.split(mark).length - 1 : 0;

const injectGet = async (app: FastifyInstance, day: string): Promise<Week> => {
  const res = await app.inject({ method: 'GET', url: `/api/tasks?from=${day}&to=${day}` });
  return res.json() as Week;
};

const injectPut = async (app: FastifyInstance, id: string, day: string, patch: Patch, meta?: WriteMeta) => {
  const res = await app.inject({
    method: 'PUT', url: `/api/tasks/${id}/days/${day}`,
    payload: meta ? { ...patch, ...meta } : patch,
  });
  return { status: res.statusCode, body: res.json() as TaskPutReply & { code?: string; note?: string } };
};

const trackArrival = (w: World, patch: Patch, meta: WriteMeta | undefined, body: TaskPutReply) => {
  if (!meta) return;
  const devMap = w.maxReached.get(meta.writer) ?? {};
  (['done', 'minutes', 'difficulty'] as SimpleField[]).forEach((f) => {
    if (patch[f] === undefined) return;
    const prev = devMap[f];
    if (!prev || meta.seq > prev.seq) {
      devMap[f] = { seq: meta.seq, value: patch[f] };
      w.lastAppliedOwner[f] = { writer: meta.writer, seq: meta.seq, value: patch[f] };
      return;
    }
    // Stale write from the same device must never overwrite a newer value from that device when no other device wrote in between.
    if (w.lastAppliedOwner[f]?.writer === meta.writer && body[f] !== w.lastAppliedOwner[f]!.value) {
      throw new Error(`stale ${f} from ${meta.writer} seq=${meta.seq} overwrote seq=${w.lastAppliedOwner[f]!.seq}`);
    }
  });
  w.maxReached.set(meta.writer, devMap);
};

const makePut = (w: World, dev: number, resolveLate: (job: NetJob) => void) =>
  (id: string, day: string, patch: Patch, meta?: WriteMeta) =>
    new Promise<TaskPutReply>((resolve, reject) => {
      const job: NetJob = {
        dev, kind: 'put',
        run: async () => {
          const roll = w.rand();
          if (!job.dead && roll < 0.1) { reject(new TaskRequestError(500)); return; }
          const out = await injectPut(w.app, id, day, patch, meta);
          if (out.status === 200) trackArrival(w, patch, meta, out.body);
          if (roll < 0.2) { reject(new TaskRequestError(500)); return; }
          if (out.status !== 200) { reject(new TaskRequestError(out.status, out.body.code, out.body.note)); return; }
          resolve(out.body);
        },
      };
      resolveLate(job);
    });

const makeGet = (w: World, dev: number) => (from: string) =>
  new Promise<Week>((resolve, reject) => {
    w.net.push({
      dev, kind: 'get',
      run: async () => {
        if (w.rand() < 0.1) { reject(new Error('net')); return; }
        resolve(await injectGet(w.app, from));
      },
    });
  });

export const makeDevice = (w: World, dev: number, writer: string, seqRef = { value: 0 }): Device => {
  const makeMeta = (baseNote?: string): WriteMeta => {
    seqRef.value += 1;
    return { writer, seq: seqRef.value, ...(baseNote !== undefined ? { baseNote } : {}) };
  };
  return {
    dev, writer, seqRef,
    store: w.mods.createStore({
      get: makeGet(w, dev),
      put: makePut(w, dev, (job) => w.net.push(job)),
      makeMeta,
    }, SYNC_DAY),
  };
};

export const noteOf = (mods: WebSyncMods, d: Device, task: Task): string =>
  mods.dayTasks(d.store.snapshot(), SYNC_DAY).find((t) => t.id === task.id)?.note ?? task.note;

export const recordFieldWrite = (_w: World, _d: Device, _field: SimpleField, _value: boolean | number | Difficulty | null) => {};
