import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkSyncInvariants, insertAt, makeSyncDevice, makeSyncWorld, makeTimerTracker,
  rng, SYNC_DAYS, type SyncDevice, type SyncWorld,
} from './diary-sync.helper';

const flushMicro = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };

const doType = (w: SyncWorld, d: SyncDevice, day: string) => {
  const mark = w.nextMark(`D${d.dev}T`);
  const cur = d.store.snapshot().entries[day]?.text ?? '';
  w.timers.withKey(`${d.dev}:${day}`, () => d.store.type(day, insertAt(cur, mark, w.rand), false));
  d.composing = false;
  w.marks.push({ id: mark, day });
};

const doCompose = (w: SyncWorld, d: SyncDevice, day: string) => {
  const cur = d.store.snapshot().entries[day]?.text ?? '';
  if (!d.composing) {
    const next = `${cur}pin`;
    w.timers.withKey(`${d.dev}:${day}`, () => { d.store.compose(day); d.store.type(day, next, true); });
    d.composing = true; d.composedText = next;
    return;
  }
  const mark = w.nextMark(`D${d.dev}I`);
  const base = cur.replace(/pin$/, '');
  w.timers.withKey(`${d.dev}:${day}`, () => d.store.type(day, insertAt(base, mark, w.rand), false));
  d.composing = false;
  w.marks.push({ id: mark, day });
};

const doVoice = (w: SyncWorld, d: SyncDevice, day: string) => {
  const mark = w.nextMark(`D${d.dev}V`);
  const res = w.timers.withKey(`${d.dev}:${day}`, () => d.store.append(day, mark));
  if (res.ok) { d.composing = false; w.marks.push({ id: mark, day }); }
};

const doVisibility = (w: SyncWorld, d: SyncDevice) => {
  if (!d.hidden) { d.store.suspend(); d.hidden = true; return; }
  d.store.show(SYNC_DAYS[0]); d.hidden = false;
};

const doDaySwitch = (w: SyncWorld, d: SyncDevice) => {
  const to = w.pick(SYNC_DAYS);
  if (to === d.store.snapshot().day) return;
  d.store.select(to);
  d.composing = false;
};

const doStep = (w: SyncWorld, d: SyncDevice) => {
  const day = d.store.snapshot().day;
  const roll = w.rand();
  if (roll < 0.24 && !d.hidden) doType(w, d, day);
  else if (roll < 0.38 && !d.hidden) doCompose(w, d, day);
  else if (roll < 0.48 && !d.hidden) doVoice(w, d, day);
  else if (roll < 0.6) vi.advanceTimersByTime(w.rand() < 0.5 ? 250 : 650);
  else if (roll < 0.8 && w.net.length) w.net.splice(Math.floor(w.rand() * w.net.length), 1)[0]!.run();
  else if (roll < 0.88) doVisibility(w, d);
  else if (roll < 0.94) doDaySwitch(w, d);
  else SYNC_DAYS.forEach((dd) => {
    if (d.store.snapshot().entries[dd]?.status !== 'failed') return;
    d.store.retry(dd);
    if (dd === day) d.composing = false;
  });
};

const runSeed = async (seed: number) => {
  const timers = makeTimerTracker();
  const tagRef = { tag: `seed=${seed} init` };
  const w = makeSyncWorld(seed, rng(seed), timers);
  const devs = [makeSyncDevice(w, 0, () => tagRef.tag), makeSyncDevice(w, 1, () => tagRef.tag)];
  try {
    devs.forEach((d) => d.store.show(SYNC_DAYS[0]));
    await flushMicro();
    for (let step = 0; step < 60; step += 1) {
      tagRef.tag = `seed=${seed} step=${step}`;
      doStep(w, w.pick(devs));
      await flushMicro();
      checkSyncInvariants(w, devs, tagRef.tag);
    }
  } finally {
    w.db.close();
    timers.restore();
  }
};

describe('T164 two-device diary parity against real server rules', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('keeps every mark on the server, freezes box during composition and shows 正在保存… only with a live request or timer across 400 seeds', { meta: { guards: ['R392.25'] }, timeout: 30_000 }, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let ran = 0;
    for (let seed = 1; seed <= 400; seed += 1) { await runSeed(seed); ran += 1; }
    expect(ran).toBe(400);
  });
});
