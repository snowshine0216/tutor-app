import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../../backend/src/server';
import { openDb, type Db } from '../../backend/src/store/db';
import { testConfig } from '../../backend/src/test-config';
import type { Difficulty, Task } from '../../web/src/today/api';
import { countMark, loadWebSyncMods, makeDevice, noteOf, recordFieldWrite, rng, SYNC_DAY, type Device, type NetJob, type SimpleField, type WebSyncMods, type World } from './task-sync.helper';
import { runReplaceAndShortenCases, runReplaceRandomSeeds } from './task-sync-replace.helper';
import { checkRepeatedNoteSave } from './task-sync-repeat.helper';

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

const makeWorld = async (seed: number, copiedTab = false) => {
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
  const shared = `w-${seed}-0`;
  const devs = [makeDevice(world, 0, shared), makeDevice(world, 1, copiedTab ? shared : `w-${seed}-1`)];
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
  if (rounds >= 6) return;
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
  const d0 = devs[0]!; const held = await sendOldThenReload(world, d0, task);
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

const runCopiedReplaceCase = async (seed: number) => {
  const { world, devs, task } = await makeWorld(seed, true);
  world.rand = () => 0.99;
  const [a, b] = [devs[0]!, devs[1]!];
  a.store.actions(SYNC_DAY, task).set({ done: true }); await drain(world, devs, []);
  a.store.actions(SYNC_DAY, task).type('note', '一'); a.store.actions(SYNC_DAY, task).flush('note'); await drain(world, devs, []);
  b.store.actions(SYNC_DAY, task).set({ minutes: 20 }); await drain(world, devs, []);
  b.store.actions(SYNC_DAY, task).type('note', '二号'); b.store.actions(SYNC_DAY, task).flush('note'); await drain(world, devs, []);
  const srv = await world.baseTask();
  expect(srv.note).toBe('二号');
  expect(noteOf(world.mods, b, srv)).toBe(srv.note);
};

const runCopiedConcurrentCase = async (seed: number) => {
  const w2 = await makeWorld(seed, true);
  w2.world.rand = () => 0.99;
  const [a2, b2] = [w2.devs[0]!, w2.devs[1]!];
  a2.store.actions(SYNC_DAY, w2.task).type('note', '甲'); a2.store.actions(SYNC_DAY, w2.task).flush('note'); await drain(w2.world, w2.devs, []);
  b2.store.actions(SYNC_DAY, w2.task).type('note', '乙'); b2.store.actions(SYNC_DAY, w2.task).flush('note'); await drain(w2.world, w2.devs, []);
  const srv2 = await w2.world.baseTask();
  expect(srv2.note).toContain('甲');
  expect(srv2.note).toContain('乙');
  expect(noteOf(w2.world.mods, b2, srv2)).toBe(srv2.note);
};

const runCopiedTabCheck = async (seed: number) => { await runCopiedReplaceCase(seed); await runCopiedConcurrentCase(seed + 1); };
const reloadDeviceClean = async (world: World, d: Device, taskId: string, copiedTab: boolean) => {
  if (d.store.snapshot().entries[world.mods.taskKey(SYNC_DAY, taskId)]?.status === 'failed') return;
  const matched = world.net.filter((j) => j.dev === d.dev && j.kind === 'put');
  if (copiedTab && matched.length > 0) return;
  d.store.suspend();
  const puts = world.net.filter((j) => j.dev === d.dev && j.kind === 'put');
  world.net = world.net.filter((j) => !(j.dev === d.dev && j.kind === 'put'));
  for (const j of puts) { j.dead = true; await j.run(); await flushMicro(); }
  d.store = makeDevice(world, d.dev, d.writer, d.seqRef).store;
  d.store.show(SYNC_DAY);
  const gets = world.net.filter((j) => j.dev === d.dev && j.kind === 'get');
  world.net = world.net.filter((j) => !(j.dev === d.dev && j.kind === 'get'));
  for (const j of gets) { await j.run(); await flushMicro(); }
};

const runSeedStep = async (world: World, devs: Device[], task: Task, heldLate: NetJob[], twoNoteWriters: boolean, copiedTab: boolean) => {
  const d = devs[Math.floor(world.rand() * (twoNoteWriters ? devs.length : 1))]!;
  const roll = world.rand();
  if (roll < 0.14) await reloadDeviceClean(world, d, task.id, copiedTab);
  else if (roll < 0.34 && world.net.length) await world.net.splice(Math.floor(world.rand() * world.net.length), 1)[0]!.run();
  else if (roll < 0.4 && heldLate.length) await heldLate.shift()!.run();
  else if (roll < 0.46) d.store.actions(SYNC_DAY, task).retry();
  else if (!twoNoteWriters && world.rand() < 0.25) stepWrite(world, devs[1]!, task, false);
  else if (world.mods.dayTasks(d.store.snapshot(), SYNC_DAY).some((t) => t.id === task.id)) {
    stepWrite(world, d, task, !world.net.some((j) => j.dev === d.dev && j.kind === 'get' && !j.dead));
  } else if (d.store.snapshot().weeks[SYNC_DAY]?.load === 'failed') d.store.retryLoad();
  await flushMicro();
};

const checkCopiedPageMatches = async (world: World, devs: Device[], heldLate: NetJob[], seed: number) => {
  devs.forEach((d) => d.store.show(SYNC_DAY));
  world.rand = () => 0.99;
  await drain(world, devs, heldLate);
  const finalSrv = await world.baseTask();
  devs.forEach((d) => expect(noteOf(world.mods, d, finalSrv), `seed=${seed} copied D${d.dev} page!=server`).toBe(finalSrv.note));
};

const assertSeedEnd = async (world: World, devs: Device[], heldLate: NetJob[], seed: number, twoNoteWriters: boolean, copiedTab: boolean) => {
  const srv = await world.baseTask();
  for (const mark of world.marks) {
    const onSrv = countMark(srv.note, mark);
    expect(onSrv >= 1 || devs.some((d) => noteOf(world.mods, d, srv).includes(mark)), `seed=${seed} lost mark ${mark}`).toBe(true);
    if (!twoNoteWriters) expect(onSrv, `seed=${seed} duplicated mark ${mark}`).toBeLessThanOrEqual(1);
  }
  if (!twoNoteWriters) expect(noteOf(world.mods, devs[0]!, srv), `seed=${seed} page!=server`).toBe(srv.note);
  if (copiedTab) await checkCopiedPageMatches(world, devs, heldLate, seed);
  (['done', 'minutes', 'difficulty'] as SimpleField[]).forEach((field) => {
    const owner = world.lastAppliedOwner[field];
    if (owner) expect(srv[field], `seed=${seed} stale ${field}`).toBe(owner.value);
  });
};
const checkSeed = async (seed: number, twoNoteWriters: boolean, copiedTab = false) => {
  const { world, devs, task, heldLate } = await makeWorld(seed, copiedTab);
  for (let step = 0; step < 22; step += 1) await runSeedStep(world, devs, task, heldLate, twoNoteWriters, copiedTab);
  await drain(world, devs, heldLate);
  await assertSeedEnd(world, devs, heldLate, seed, twoNoteWriters, copiedTab);
};
describe('T162 task sync against real routes', () => {
  it('keeps every note mark without loss and never reverts device fields across 250 two-device seeds', { meta: { guards: ['R397.13'] }, timeout: 90_000 }, async () => {
    for (let seed = 1; seed <= 250; seed += 1) await checkSeed(seed, true, seed % 3 === 0);
  });
  it('never doubles a device own overlapping, lost, failed, repeated or late-after-reload note across 250 seeds', { timeout: 90_000 }, async () => {
    for (let seed = 1001; seed <= 1250; seed += 1) await checkSeed(seed, false);
    await makeSeededDevNoteCheck(9001);
  });
  it('recovers a copied browser tab with a new writer id and keeps both notes matching server', { meta: { guards: ['R397.15'] } }, () => runCopiedTabCheck(9501));
  it('never brings back corrected or shortened own notes across lost, late, crossed answers and copied tabs', { timeout: 90_000 }, async () => {
    await runReplaceAndShortenCases(app, mods); await runReplaceRandomSeeds(app, mods, 200);
  });
  it('treats repeated same-value stale replies as saved without rotating writer or joining own correction', { meta: { guards: ['R397.18'] } }, async () => { expect(await checkRepeatedNoteSave(app, mods)).toEqual({ srv: '我做了九题', page: '我做了九题', writer: 'w-repeat-same', status: 'saved' }); });
});
