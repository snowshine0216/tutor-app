import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkInvariants, DAYS, insertVoiceResult, makeDevice, makeWorld, rng, type Device, type World,
} from './full.property.helper';

const flushMicro = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };

const doType = (w: World, d: Device, day: string) => {
  const mark = w.nextMark(`D${d.dev}T`);
  const cur = d.diary.snapshot().entries[day]?.text ?? '';
  d.diary.type(day, cur ? `${cur}\n${mark}` : mark, false);
  d.composing = false;
  w.marks.push({ id: mark, kind: 'diary', day, dev: d.dev });
};

const doCompose = (w: World, d: Device, day: string) => {
  const cur = d.diary.snapshot().entries[day]?.text ?? '';
  if (!d.composing) {
    d.diary.compose(day); d.composing = true; d.diary.type(day, `${cur}pin`, true);
    return;
  }
  const mark = w.nextMark(`D${d.dev}I`);
  const base = cur.replace(/pin$/, '');
  d.diary.type(day, base ? `${base}\n${mark}` : mark, false);
  d.composing = false;
  w.marks.push({ id: mark, kind: 'diary', day, dev: d.dev });
};

const doVoice = (w: World, d: Device, day: string, rand: () => number) => {
  const ds = d.dict.snapshot();
  if (ds.phase === 'idle') {
    const tids = [...w.tasksDb.values()].filter((t) => t.day === day).map((t) => t.id);
    const target = tids.length && rand() < 0.45 ? { kind: 'note' as const, day, taskId: w.pick(tids) } : { kind: 'diary' as const, day };
    d.dict.start(target);
  } else if (ds.phase === 'listening') { d.feed(); d.dict.stop(); }
  else if (ds.phase === 'result') insertVoiceResult(w, d, rand);
};

const doParent = (w: World, devs: Device[], rand: () => number) => {
  const ids = [...w.tasksDb.keys()];
  if (!ids.length) return;
  const oldId = w.pick(ids);
  const row = w.tasksDb.get(oldId)!;
  if (rand() < 0.65) {
    const newId = w.nextTaskId();
    w.tasksDb.delete(oldId);
    w.tasksDb.set(newId, { ...row, id: newId });
    w.taskAliases.set(oldId, newId);
    devs.forEach((dv) => { dv.dict.retargetTask(oldId, newId, row.day, 'day'); dv.today.notifyRenamed({ oldId, newId, day: row.day, scope: 'day' }); dv.today.refresh(); });
    return;
  }
  w.tasksDb.delete(oldId);
  w.deletedTasks.add(oldId);
  devs.forEach((dv) => dv.today.refresh({ id: oldId, day: row.day, scope: 'day' }));
};

const doVisibility = (d: Device) => {
  if (!d.hidden) { d.diary.suspend(); d.today.suspend(); d.dict.leave(); d.hidden = true; return; }
  d.diary.show(DAYS[0]); d.today.show(DAYS[0]); d.hidden = false;
};

const runStep = (w: World, devs: Device[], d: Device, rand: () => number) => {
  const day = d.diary.snapshot().day;
  const roll = rand();
  if (roll < 0.2 && !d.hidden) doType(w, d, day);
  else if (roll < 0.28 && !d.hidden) doCompose(w, d, day);
  else if (roll < 0.4) vi.advanceTimersByTime(rand() < 0.5 ? 250 : 650);
  else if (roll < 0.65 && w.net.length) w.net.splice(Math.floor(rand() * w.net.length), 1)[0]!.run();
  else if (roll < 0.72) { const to = w.pick(DAYS); d.diary.select(to); d.today.select(to); d.dict.leave(); d.composing = false; }
  else if (roll < 0.78) doVisibility(d);
  else if (roll < 0.84 && rand() < 0.5) doParent(w, devs, rand);
  else if (roll < 0.84) DAYS.forEach((dd) => { if (d.diary.snapshot().entries[dd]?.status === 'failed') d.diary.retry(dd); });
  else if (!d.hidden) doVoice(w, d, day, rand);
};

const runSeed = async (seed: number) => {
  const rand = rng(seed);
  const w = makeWorld(rand);
  const devs = [makeDevice(w, 0, rand), makeDevice(w, 1, rand)];
  devs.forEach((d) => { d.diary.show(DAYS[0]); d.today.show(DAYS[0]); });
  for (let step = 0; step < 36; step += 1) {
    runStep(w, devs, w.pick(devs), rand);
    await flushMicro();
    checkInvariants(w, devs, seed, step);
  }
  devs.forEach((d) => d.dict.leave());
  while (w.net.length) { w.net.shift()!.run(); await flushMicro(); }
  devs.forEach((d) => expect(w.mics[d.dev], `seed=${seed} mic leak`).toBe(0));
};

describe('F164 full two-device real-store property test', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('preserves every marked typed and spoken piece across 250 two-device histories', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    for (let seed = 1; seed <= 250; seed += 1) await runSeed(seed);
  }, 30_000);
});
