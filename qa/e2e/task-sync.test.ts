import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../backend/src/server';
import { openDb, type Db } from '../../backend/src/store/db';
import { testConfig } from '../../backend/src/test-config';
import type { Difficulty, Task } from '../../web/src/today/api';
import { countMark, loadWebSyncMods, makeDevice, noteOf, recordFieldWrite, rng, SYNC_DAY, type Device, type NetJob, type SimpleField, type WebSyncMods, type World } from './task-sync.helper';

let db: Db;
let app: FastifyInstance;
let mods: WebSyncMods;

beforeAll(async () => {
  mods = await loadWebSyncMods();
  db = openDb(':memory:');
  app = await buildServer({ db, config: testConfig({}), pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }) });
});
afterAll(async () => { await app.close(); db.close(); });

const flushMicro = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };
const fetchTask = async (id: string): Promise<Task> =>
  (await app.inject({ method: 'GET', url: `/api/tasks?from=${SYNC_DAY}&to=${SYNC_DAY}` })).json().days[0].tasks.find((t: Task) => t.id === id) as Task;

const makeWorld = async (seed: number) => {
  const base = (await app.inject({
    method: 'POST', url: '/api/tasks',
    payload: { id: randomUUID(), title: `S${seed}`, subject: 'math', detail: '', repeat: 'none', weekdays: [], startDay: SYNC_DAY },
  })).json() as Task;
  const heldLate: NetJob[] = [];
  const world: World = {
    app, taskId: base.id, rand: rng(seed), net: [], marks: [], markSeq: 0, mods,
    maxReached: new Map(), lastAppliedOwner: {}, baseTask: () => fetchTask(base.id),
    reload: (d) => { d.store.suspend(); world.net.filter((j) => j.dev === d.dev).forEach((j) => { j.dead = true; }); d.store = makeDevice(world, d.dev, d.writer, d.seqRef).store; d.store.show(SYNC_DAY); },
  };
  const devs = [makeDevice(world, 0, `w-${seed}-0`), makeDevice(world, 1, `w-${seed}-1`)];
  devs.forEach((d) => d.store.show(SYNC_DAY));
  await drain(world, devs, heldLate);
  return { world, devs, task: await world.baseTask(), heldLate };
};

const writeNote = (w: World, d: Device, task: Task, row: ReturnType<Device['store']['actions']>) => {
  w.markSeq += 1;
  const mark = `⟪${d.dev}-${w.markSeq}⟫`;
  const cur = noteOf(w.mods, d, task);
  const next = cur ? `${cur}${mark}` : mark;
  if (next.length > 900) return;
  w.marks.push(mark);
  row.type('note', next);
  row.flush('note');
};

const stepWrite = (w: World, d: Device, task: Task, allowNote: boolean) => {
  const row = d.store.actions(SYNC_DAY, w.mods.dayTasks(d.store.snapshot(), SYNC_DAY).find((t) => t.id === task.id) ?? task);
  const roll = w.rand();
  if (allowNote && roll < 0.42) { writeNote(w, d, task, row); return; }
  if (roll < 0.62) { const done = w.rand() < 0.5; recordFieldWrite(w, d, 'done', done); row.set({ done }); return; }
  if (roll < 0.8) { const minutes = [10, 20, 30, null][Math.floor(w.rand() * 4)]!; recordFieldWrite(w, d, 'minutes', minutes); row.set({ minutes }); return; }
  const difficulty = (['easy', 'right', 'hard', null] as (Difficulty | null)[])[Math.floor(w.rand() * 4)]!;
  recordFieldWrite(w, d, 'difficulty', difficulty);
  row.set({ difficulty });
};

const drain = async (w: World, devs: Device[], heldLate: NetJob[], rounds = 0): Promise<void> => {
  while (w.net.length > 0) { await w.net.shift()!.run(); await flushMicro(); }
  while (heldLate.length > 0) { await heldLate.shift()!.run(); await flushMicro(); }
  if (rounds >= 4) return;
  const retried = devs.some((d) => {
    const e = d.store.snapshot().entries[w.mods.taskKey(SYNC_DAY, w.taskId)];
    if (e?.status !== 'failed') return false;
    d.store.actions(SYNC_DAY, e.base).retry();
    return true;
  });
  if (retried || w.net.length > 0) { await flushMicro(); await drain(w, devs, heldLate, rounds + 1); }
};

const sendOldThenReload = async (world: World, d0: Device, task: Task) => {
  d0.store.actions(SYNC_DAY, task).set({ done: true, minutes: 10, difficulty: 'easy' });
  d0.store.actions(SYNC_DAY, task).type('note', '旧');
  d0.store.actions(SYNC_DAY, task).flush('note');
  const held = world.net.splice(0, world.net.length).map((j) => ({ ...j, dead: true }));
  world.reload(d0);
  return held;
};

const makeSeededDevNoteCheck = async (seed: number) => {
  const { world, devs, task, heldLate } = await makeWorld(seed);
  const d0 = devs[0]!;
  const held = await sendOldThenReload(world, d0, task);
  await drain(world, devs, []);
  const freshTask = await world.baseTask();
  d0.store.actions(SYNC_DAY, freshTask).set({ done: false, minutes: 30, difficulty: 'hard' });
  d0.store.actions(SYNC_DAY, freshTask).type('note', '新');
  d0.store.actions(SYNC_DAY, freshTask).flush('note');
  await drain(world, devs, []);
  while (held.length) { await held.shift()!.run(); await flushMicro(); }
  await drain(world, devs, heldLate);
  expect(await world.baseTask()).toMatchObject({ done: false, minutes: 30, difficulty: 'hard', note: '新' });
};

const flushDeviceKind = async (world: World, dev: number, kind: 'put' | 'get') => {
  const matched = world.net.filter((j) => j.dev === dev && j.kind === kind);
  world.net = world.net.filter((j) => !(j.dev === dev && j.kind === kind));
  for (const j of matched) { if (kind === 'put') j.dead = true; await j.run(); await flushMicro(); }
};

const reloadDeviceClean = async (world: World, d: Device, taskId: string) => {
  if (d.store.snapshot().entries[world.mods.taskKey(SYNC_DAY, taskId)]?.status === 'failed') return;
  d.store.suspend();
  await flushDeviceKind(world, d.dev, 'put');
  d.store = makeDevice(world, d.dev, d.writer, d.seqRef).store;
  d.store.show(SYNC_DAY);
  await flushDeviceKind(world, d.dev, 'get');
};

const runLoadedWrite = (world: World, d: Device, task: Task) => {
  if (!world.mods.dayTasks(d.store.snapshot(), SYNC_DAY).some((t) => t.id === task.id)) {
    if (d.store.snapshot().weeks[SYNC_DAY]?.load === 'failed') d.store.retryLoad();
    return;
  }
  stepWrite(world, d, task, !world.net.some((j) => j.dev === d.dev && j.kind === 'get' && !j.dead));
};

const runSeedStep = async (world: World, devs: Device[], task: Task, heldLate: NetJob[], twoNoteWriters: boolean) => {
  const d = devs[Math.floor(world.rand() * (twoNoteWriters ? devs.length : 1))]!;
  const roll = world.rand();
  if (roll < 0.14) await reloadDeviceClean(world, d, task.id);
  else if (roll < 0.34 && world.net.length) await world.net.splice(Math.floor(world.rand() * world.net.length), 1)[0]!.run();
  else if (roll < 0.4 && heldLate.length) await heldLate.shift()!.run();
  else if (roll < 0.46) d.store.actions(SYNC_DAY, task).retry();
  else if (!twoNoteWriters && world.rand() < 0.25) stepWrite(world, devs[1]!, task, false);
  else runLoadedWrite(world, d, task);
  await flushMicro();
};

const checkSeed = async (seed: number, twoNoteWriters: boolean) => {
  const { world, devs, task, heldLate } = await makeWorld(seed);
  for (let step = 0; step < 22; step += 1) await runSeedStep(world, devs, task, heldLate, twoNoteWriters);
  await drain(world, devs, heldLate);
  const srv = await world.baseTask();
  for (const mark of world.marks) {
    const onSrv = countMark(srv.note, mark);
    expect(onSrv >= 1 || devs.some((d) => noteOf(world.mods, d, srv).includes(mark)), `seed=${seed} lost mark ${mark}`).toBe(true);
    if (!twoNoteWriters) expect(onSrv, `seed=${seed} duplicated mark ${mark}`).toBeLessThanOrEqual(1);
  }
  (['done', 'minutes', 'difficulty'] as SimpleField[]).forEach((field) => {
    const owner = world.lastAppliedOwner[field];
    if (owner) expect(srv[field], `seed=${seed} stale ${field}`).toBe(owner.value);
  });
};

describe('T162 task sync against real routes', () => {
  it('keeps every note mark without loss and never reverts device fields across 250 two-device seeds', { meta: { guards: ['R397.13'] }, timeout: 20_000 }, async () => {
    for (let seed = 1; seed <= 250; seed += 1) await checkSeed(seed, true);
  });
  it('never doubles a device own overlapping, lost, failed, repeated or late-after-reload note across 250 seeds', { timeout: 20_000 }, async () => {
    for (let seed = 1001; seed <= 1250; seed += 1) await checkSeed(seed, false);
    await makeSeededDevNoteCheck(9001);
  });
});
