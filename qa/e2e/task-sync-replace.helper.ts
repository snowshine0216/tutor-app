import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { expect } from 'vitest';
import { TaskRequestError, type Patch, type Task, type TaskPutReply } from '../../web/src/today/api';
import type { WriteMeta } from '../../web/src/today/write-meta';
import { rng, SYNC_DAY as D, type WebSyncMods } from './task-sync.helper';

type Job = {
  patch: Patch; meta?: WriteMeta; done?: { s: number; b: TaskPutReply & { code?: string; note?: string } };
  exec: () => Promise<void>; reply: (lost?: boolean) => void;
};
type RDevice = {
  store: ReturnType<WebSyncMods['createStore']>; jobs: Job[];
  activeMarks: string[]; replacedMarks: string[];
};

const flush = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };
const rowOf = (mods: WebSyncMods, d: RDevice, id: string) => mods.dayTasks(d.store.snapshot(), D).find((t) => t.id === id);
const srvOf = async (app: FastifyInstance, id: string) =>
  ((await app.inject({ method: 'GET', url: `/api/tasks?from=${D}&to=${D}` })).json().days[0].tasks as Task[]).find((t) => t.id === id)!;

const newTask = async (app: FastifyInstance) =>
  (await app.inject({
    method: 'POST', url: '/api/tasks',
    payload: { id: randomUUID(), title: 'rep', subject: 'math', detail: '', repeat: 'none', weekdays: [], startDay: D },
  })).json() as Task;

const makePut = (app: FastifyInstance, jobs: Job[]) => (id: string, day: string, patch: Patch, meta?: WriteMeta) =>
  new Promise<TaskPutReply>((res, rej) => {
    const job: Job = {
      patch, meta,
      exec: async () => {
        const r = await app.inject({ method: 'PUT', url: `/api/tasks/${id}/days/${day}`, payload: meta ? { ...patch, ...meta } : patch });
        job.done = { s: r.statusCode, b: r.json() };
      },
      reply: (lost) => {
        if (lost || !job.done) rej(new TaskRequestError(500));
        else if (job.done.s !== 200) rej(new TaskRequestError(job.done.s, job.done.b.code, job.done.b.note));
        else res(job.done.b);
      },
    };
    jobs.push(job);
  });

const makeRDevice = (app: FastifyInstance, mods: WebSyncMods, writer: string, seq: { value: number }): RDevice => {
  const jobs: Job[] = [];
  const store = mods.createStore({
    get: async () => (await app.inject({ method: 'GET', url: `/api/tasks?from=${D}&to=${D}` })).json(),
    put: makePut(app, jobs),
    makeMeta: (baseNote) => { seq.value += 1; return { writer, seq: seq.value, ...(baseNote !== undefined ? { baseNote } : {}) }; },
  }, D);
  store.show(D);
  return { store, jobs, activeMarks: [], replacedMarks: [] };
};

const waitForRow = async (mods: WebSyncMods, d: RDevice, id: string): Promise<Task> => {
  for (let i = 0; i < 40; i += 1) {
    const found = rowOf(mods, d, id);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 2));
  }
  throw new Error(`task ${id} did not load`);
};

const drainR = async (mods: WebSyncMods, d: RDevice, id: string) => {
  while (d.jobs.length) {
    const j = d.jobs.shift()!;
    if (!j.done) await j.exec();
    j.reply(); await flush();
  }
  const entry = d.store.snapshot().entries[mods.taskKey(D, id)];
  if (entry?.status === 'failed') { d.store.actions(D, entry.base).retry(); await flush(); }
};

const pickNextNote = (d: RDevice, cur: string, nextMark: () => string, r: () => number): string | undefined => {
  const ownInCur = d.activeMarks.filter((m) => cur.includes(m));
  if (!ownInCur.length || r() >= 0.68) {
    const m = nextMark();
    if (cur.length + m.length > 850) return undefined;
    d.activeMarks.push(m);
    return cur ? `${cur}${m}` : m;
  }
  const oldM = ownInCur[Math.floor(r() * ownInCur.length)]!;
  const newM = r() < 0.5 ? nextMark() : '';
  if (cur.length - oldM.length + newM.length > 850) return undefined;
  d.activeMarks = d.activeMarks.filter((x) => x !== oldM).concat(newM ? [newM] : []);
  d.replacedMarks.push(oldM);
  return cur.replace(oldM, newM);
};

const mutateNote = (mods: WebSyncMods, d: RDevice, id: string, nextMark: () => string, r: () => number) => {
  const curRow = rowOf(mods, d, id);
  if (!curRow) return;
  const next = pickNextNote(d, curRow.note, nextMark, r);
  if (next === undefined) return;
  d.store.actions(D, curRow).type('note', next);
  d.store.actions(D, curRow).flush('note');
};

const runOneAction = async (mods: WebSyncMods, devs: RDevice[], id: string, r: () => number, nextMark: () => string) => {
  const d = devs[Math.floor(r() * devs.length)]!;
  const k = r();
  if (k < 0.36) { mutateNote(mods, d, id, nextMark, r); return; }
  if (k < 0.48) { const cur = rowOf(mods, d, id); if (cur) d.store.actions(D, cur).set({ done: r() < 0.5 }); return; }
  if (k < 0.58) { d.store.suspend(); await flush(); d.store.show(D); return; }
  if (k < 0.78) {
    const open = d.jobs.filter((j) => !j.done);
    if (open.length) await open[Math.floor(r() * open.length)]!.exec();
    return;
  }
  const dn = d.jobs.filter((j) => j.done);
  if (!dn.length) return;
  const j = dn[Math.floor(r() * dn.length)]!;
  if (r() < 0.35) await j.exec();
  d.jobs.splice(d.jobs.indexOf(j), 1); j.reply(r() < 0.25);
};

const flushDeviceRound = async (mods: WebSyncMods, d: RDevice, id: string) => {
  const js = d.jobs.splice(0);
  for (const j of js.reverse()) if (!j.done) await j.exec();
  for (const j of js) j.reply();
  await flush();
  await drainR(mods, d, id);
};

const settleAll = async (mods: WebSyncMods, devs: RDevice[], id: string) => {
  for (let round = 0; round < 6; round += 1) {
    for (const d of devs) await flushDeviceRound(mods, d, id);
  }
  devs.forEach((d) => d.store.show(D));
  await flush();
};

const assertReplaceSeed = (mods: WebSyncMods, devs: RDevice[], s: Task, seed: number) => {
  const single = devs.length === 1;
  for (const d of devs) {
    const page = rowOf(mods, d, s.id)!;
    if (single) { expect(page.note, `seed=${seed} page!=server`).toBe(s.note); expect(page.done, `seed=${seed} done`).toBe(s.done); }
    for (const m of d.activeMarks) {
      expect(s.note.includes(m) || devs.some((x) => rowOf(mods, x, s.id)?.note.includes(m)), `seed=${seed} lost active ${m}`).toBe(true);
    }
    if (single) for (const oldM of d.replacedMarks) expect(s.note.includes(oldM), `seed=${seed} replaced ${oldM}`).toBe(false);
  }
};

const checkAttackD = async (app: FastifyInstance, mods: WebSyncMods) => {
  const td = await newTask(app);
  const da = makeRDevice(app, mods, 'WD', { value: 0 });
  await waitForRow(mods, da, td.id);
  da.store.actions(D, rowOf(mods, da, td.id)!).type('note', '我做了十题');
  da.store.actions(D, rowOf(mods, da, td.id)!).flush('note');
  await flush();
  const jd = da.jobs.shift()!;
  await jd.exec(); jd.reply(true); await flush();
  da.store.actions(D, rowOf(mods, da, td.id)!).type('note', '我做了九题');
  da.store.actions(D, rowOf(mods, da, td.id)!).flush('note');
  await flush(); await drainR(mods, da, td.id);
  expect((await srvOf(app, td.id)).note).toBe('我做了九题');
};

const checkAttackE = async (app: FastifyInstance, mods: WebSyncMods) => {
  const te = await newTask(app);
  const de = makeRDevice(app, mods, 'WE', { value: 0 });
  await waitForRow(mods, de, te.id);
  de.store.actions(D, rowOf(mods, de, te.id)!).type('note', '今天很累很累');
  de.store.actions(D, rowOf(mods, de, te.id)!).flush('note');
  await flush();
  de.store.actions(D, rowOf(mods, de, te.id)!).type('note', '今天很累');
  de.store.suspend(); await flush();
  const [x, y] = de.jobs.splice(0);
  await x!.exec(); await y!.exec(); x!.reply(); y!.reply(); await flush();
  de.store.show(D); await drainR(mods, de, te.id);
  expect((await srvOf(app, te.id)).note).toBe('今天很累');
};

export const runReplaceAndShortenCases = async (app: FastifyInstance, mods: WebSyncMods) => {
  await checkAttackD(app, mods);
  await checkAttackE(app, mods);
};

const runOneReplaceSeed = async (app: FastifyInstance, mods: WebSyncMods, seed: number) => {
  const r = rng(seed + 5000);
  const t = await newTask(app);
  const two = seed % 2 === 0;
  const copied = two && seed % 4 === 0;
  const devs = two
    ? [makeRDevice(app, mods, `rs${seed}a`, { value: 0 }), makeRDevice(app, mods, copied ? `rs${seed}a` : `rs${seed}b`, { value: 0 })]
    : [makeRDevice(app, mods, `rs${seed}a`, { value: 0 })];
  for (const d of devs) await waitForRow(mods, d, t.id);
  let seq = 0;
  const nextMark = () => `(${(seq += 1)})`;
  for (let step = 0; step < 18; step += 1) { await runOneAction(mods, devs, t.id, r, nextMark); await flush(); }
  await settleAll(mods, devs, t.id);
  assertReplaceSeed(mods, devs, await srvOf(app, t.id), seed);
};

export const runReplaceRandomSeeds = async (app: FastifyInstance, mods: WebSyncMods, count = 200) => {
  for (let seed = 1; seed <= count; seed += 1) await runOneReplaceSeed(app, mods, seed);
};
