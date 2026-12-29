import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { expect } from 'vitest';
import { TaskRequestError, type Patch, type Task, type TaskPutReply } from '../../web/src/today/api';
import type { WriteMeta } from '../../web/src/today/write-meta';
import { SYNC_DAY as D, type WebSyncMods } from './task-sync.helper';

type Job = {
  meta?: WriteMeta;
  done?: { s: number; b: TaskPutReply & { code?: string; note?: string } };
  exec: () => Promise<void>;
  reply: () => void;
};

const flush = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };
const srvOf = async (app: FastifyInstance, id: string) =>
  ((await app.inject({ method: 'GET', url: `/api/tasks?from=${D}&to=${D}` })).json().days[0].tasks as Task[]).find((t) => t.id === id)!;
const newTask = async (app: FastifyInstance) =>
  (await app.inject({
    method: 'POST', url: '/api/tasks',
    payload: { id: randomUUID(), title: 'rep-same', subject: 'math', detail: '', repeat: 'none', weekdays: [], startDay: D },
  })).json() as Task;

const makePut = (app: FastifyInstance, jobs: Job[]) => (id: string, day: string, patch: Patch, meta?: WriteMeta) =>
  new Promise<TaskPutReply>((res, rej) => {
    const job: Job = {
      meta,
      exec: async () => {
        const r = await app.inject({ method: 'PUT', url: `/api/tasks/${id}/days/${day}`, payload: meta ? { ...patch, ...meta } : patch });
        job.done = { s: r.statusCode, b: r.json() };
      },
      reply: () => {
        if (!job.done || job.done.s !== 200) rej(new TaskRequestError(job.done?.s ?? 500, job.done?.b.code, job.done?.b.note));
        else res(job.done.b);
      },
    };
    jobs.push(job);
  });

const makeRepeatDevice = (app: FastifyInstance, mods: WebSyncMods, writer: string) => {
  const jobs: Job[] = [];
  let seq = 0;
  const store = mods.createStore({
    get: async () => (await app.inject({ method: 'GET', url: `/api/tasks?from=${D}&to=${D}` })).json(),
    put: makePut(app, jobs),
    makeMeta: (baseNote) => { seq += 1; return { writer, seq, ...(baseNote !== undefined ? { baseNote } : {}) }; },
  }, D);
  store.show(D);
  return { store, jobs };
};

const drainJobs = async (jobs: Job[]) => {
  while (jobs.length) {
    const j = jobs.shift()!;
    if (!j.done) await j.exec();
    j.reply();
    await flush();
  }
};

const waitRow = async (mods: WebSyncMods, store: ReturnType<WebSyncMods['createStore']>, id: string) => {
  for (let i = 0; i < 40; i += 1) {
    const found = mods.dayTasks(store.snapshot(), D).find((t) => t.id === id);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 2));
  }
  throw new Error(`task ${id} did not load`);
};

const repeatFirstNote = async (mods: WebSyncMods, store: ReturnType<WebSyncMods['createStore']>, jobs: Job[], id: string) => {
  const first = await waitRow(mods, store, id);
  store.actions(D, first).type('note', '我做了十题');
  store.actions(D, first).flush('note');
  await flush();
  const job = jobs.shift()!;
  await job.exec();
  await job.exec();
  expect(job.done?.b).toMatchObject({ note: '我做了十题', stale: ['note'] });
  job.reply();
  await flush();
  expect(jobs).toHaveLength(0);
};

const verifyNoteCorrection = async (
  app: FastifyInstance, mods: WebSyncMods, store: ReturnType<WebSyncMods['createStore']>, jobs: Job[], id: string,
) => {
  const mid = mods.dayTasks(store.snapshot(), D).find((t) => t.id === id)!;
  store.actions(D, mid).type('note', '我做了九题');
  store.actions(D, mid).flush('note');
  await flush();
  const writer = jobs[0]?.meta?.writer;
  await drainJobs(jobs);
  const srv = (await srvOf(app, id)).note;
  const page = mods.dayTasks(store.snapshot(), D).find((t) => t.id === id)!.note;
  return { srv, page, writer };
};

export const checkRepeatedNoteSave = async (app: FastifyInstance, mods: WebSyncMods) => {
  const task = await newTask(app);
  const { store, jobs } = makeRepeatDevice(app, mods, 'w-repeat-same');
  await repeatFirstNote(mods, store, jobs, task.id);
  const out = await verifyNoteCorrection(app, mods, store, jobs, task.id);
  const status = await checkRepeatedSimpleFields(app, mods, store, jobs, task.id);
  return { ...out, status };
};

const checkRepeatedSimpleFields = async (
  app: FastifyInstance, mods: WebSyncMods, store: ReturnType<WebSyncMods['createStore']>, jobs: Job[], id: string,
) => {
  const cur = mods.dayTasks(store.snapshot(), D).find((t) => t.id === id)!;
  store.actions(D, cur).set({ done: true, minutes: 20, difficulty: 'easy' });
  await flush();
  const job = jobs.shift()!;
  await job.exec();
  await job.exec();
  expect(job.done?.b).toMatchObject({ done: true, minutes: 20, difficulty: 'easy', stale: ['done', 'minutes', 'difficulty'] });
  job.reply();
  await flush();
  expect(jobs).toHaveLength(0);
  const entry = store.snapshot().entries[mods.taskKey(D, id)];
  const srv = await srvOf(app, id);
  expect(srv).toMatchObject({ done: true, minutes: 20, difficulty: 'easy', note: '我做了九题' });
  expect(mods.dayTasks(store.snapshot(), D).find((t) => t.id === id)).toMatchObject({ done: true, minutes: 20, difficulty: 'easy', note: '我做了九题' });
  return entry?.status;
};
