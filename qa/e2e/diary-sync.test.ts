import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkSettledInvariants, checkSyncInvariants, insertAt, makeSyncApi, makeSyncDevice,
  makeSyncWorld, makeTimerTracker, rng, SYNC_DAYS, type SyncDevice, type SyncWorld,
} from './diary-sync.helper';

const flushMicro = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };

const doType = (w: SyncWorld, d: SyncDevice, day: string) => {
  const mark = w.nextMark(`D${d.dev}T`);
  const cur = d.store.snapshot().entries[day]?.text ?? '';
  w.timers.withKey(`${d.dev}:${day}`, () => d.store.type(day, insertAt(cur, mark, w.rand), false));
  d.composing = false;
  w.marks.push({ id: mark, day, owner: d.dev });
};

const doDeleteOwn = (w: SyncWorld, d: SyncDevice, day: string) => {
  const entry = d.store.snapshot().entries[day];
  if (!entry || d.composing || entry.status === 'failed' || entry.inFlight) return;
  const mine = w.marks.find((m) => !m.deleted && m.owner === d.dev && m.day === day && entry.text.includes(m.id));
  if (!mine || w.marks.filter((m) => !m.deleted && m.day === day && entry.text.includes(m.id)).length < 2) return;
  // Only delete when this device is synchronized with the server (base == server).
  if (entry.text !== w.serverText(day)) return;
  const next = entry.text.replace(mine.id, '').replace(/\n{3,}/g, '\n\n').trim();
  mine.deleted = true; w.deleted.add(mine.id);
  w.timers.withKey(`${d.dev}:${day}`, () => d.store.type(day, next, false));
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
  w.marks.push({ id: mark, day, owner: d.dev });
};

const doVoice = (w: SyncWorld, d: SyncDevice, day: string) => {
  const mark = w.nextMark(`D${d.dev}V`);
  const res = w.timers.withKey(`${d.dev}:${day}`, () => d.store.append(day, mark));
  if (res.ok) { d.composing = false; w.marks.push({ id: mark, day, owner: d.dev }); }
};

const canReloadInFlight = (w: SyncWorld, d: SyncDevice) => {
  const entries = Object.values(d.store.snapshot().entries);
  if (entries.some((e) => e.hold === 'draft' || e.status === 'failed' || e.status === 'too_long' || e.composing)) return false;
  if (entries.some((e) => e.dirty && !e.inFlight && e.text !== (e.serverText ?? ''))) return false;
  if (!entries.some((e) => e.inFlight)) return false;
  return entries.every((e) => !e.inFlight || w.net.some((j) => j.dev === d.dev && j.kind === 'put' && !j.dead && j.text === e.text));
};

const isCoveredAfterSuspend = (w: SyncWorld, d: SyncDevice) =>
  Object.entries(d.store.snapshot().entries).every(([dd, e]) =>
    !e.dirty || e.text === (e.serverText ?? '') || w.net.some((j) => j.dev === d.dev && j.kind === 'put' && !j.dead && j.day === dd && j.keepalive && j.text === e.text));

const doReloadInFlight = (w: SyncWorld, d: SyncDevice, getTag: () => string) => {
  if (!canReloadInFlight(w, d)) return;
  const day = d.store.snapshot().day;
  d.store.suspend();
  if (!isCoveredAfterSuspend(w, d)) return;
  w.net.filter((j) => j.dev === d.dev).forEach((j) => {
    if (!j.dead && j.kind === 'put') w.bumpPut(d.dev, j.day, -1);
    j.dead = true;
  });
  w.net = w.net.filter((j) => !(j.dev === d.dev && j.kind === 'put' && !j.keepalive));
  d.composing = false; d.hidden = false;
  d.store = makeSyncDevice(w, d.dev, getTag).store;
  d.store.show(day);
};

const retryFailedDays = (d: SyncDevice, day: string) => SYNC_DAYS.forEach((dd) => {
  if (d.store.snapshot().entries[dd]?.status !== 'failed') return;
  d.store.retry(dd);
  if (dd === day) d.composing = false;
});

const doStep = (w: SyncWorld, d: SyncDevice, getTag: () => string) => {
  const day = d.store.snapshot().day;
  const roll = w.rand();
  if (roll < 0.22 && !d.hidden) doType(w, d, day);
  else if (roll < 0.34 && !d.hidden) doCompose(w, d, day);
  else if (roll < 0.43 && !d.hidden) doVoice(w, d, day);
  else if (roll < 0.48 && !d.hidden) doDeleteOwn(w, d, day);
  else if (roll < 0.58) vi.advanceTimersByTime(w.rand() < 0.5 ? 250 : 650);
  else if (roll < 0.78 && w.net.length) w.net.splice(Math.floor(w.rand() * w.net.length), 1)[0]!.run();
  else if (roll < 0.85) { if (!d.hidden) { d.store.suspend(); d.hidden = true; } else { d.store.show(SYNC_DAYS[0]); d.hidden = false; } }
  else if (roll < 0.91) { const to = w.pick(SYNC_DAYS); if (to !== day) { d.store.select(to); d.composing = false; } }
  else if (roll < 0.96) doReloadInFlight(w, d, getTag);
  else retryFailedDays(d, day);
};

const settleDeviceDay = (d: SyncDevice, dd: string) => {
  const e = d.store.snapshot().entries[dd];
  if (!e) return;
  if (e.composing) d.store.type(dd, e.text, false);
  if (e.status === 'failed' || e.hold === 'draft') d.store.retry(dd);
  else if (e.dirty && !e.inFlight && e.status !== 'too_long') d.store.flush(dd);
};

const settleAll = async (w: SyncWorld, devs: SyncDevice[]) => {
  for (let round = 0; round < 10; round += 1) {
    devs.forEach((d) => { if (d.hidden) { d.store.show(SYNC_DAYS[0]); d.hidden = false; } d.composing = false; });
    SYNC_DAYS.forEach((dd) => devs.forEach((d) => settleDeviceDay(d, dd)));
    vi.advanceTimersByTime(1000);
    await flushMicro();
    while (w.net.length) { w.net.shift()!.run(true); await flushMicro(); }
  }
};

const runSeed = async (seed: number) => {
  const timers = makeTimerTracker();
  const tagRef = { tag: `seed=${seed} init` };
  const w = makeSyncWorld(seed, rng(seed), timers);
  const devs = [makeSyncDevice(w, 0, () => tagRef.tag), makeSyncDevice(w, 1, () => tagRef.tag)];
  try {
    devs.forEach((d) => d.store.show(SYNC_DAYS[0]));
    await flushMicro();
    for (let step = 0; step < 50; step += 1) {
      tagRef.tag = `seed=${seed} step=${step}`;
      doStep(w, w.pick(devs), () => tagRef.tag);
      await flushMicro();
      checkSyncInvariants(w, devs, tagRef.tag);
    }
    await settleAll(w, devs);
    checkSettledInvariants(w, devs, `seed=${seed} settled`);
  } finally { w.db.close(); timers.restore(); }
};

const runIdenticalParagraphB4 = async () => {
  const timers = makeTimerTracker();
  const w = makeSyncWorld(999, rng(999), timers);
  const a = makeSyncDevice(w, 0, () => 'b4-a');
  const b = makeSyncDevice(w, 1, () => 'b4-b');
  try {
    a.store.show(SYNC_DAYS[0]); b.store.show(SYNC_DAYS[0]); await flushMicro();
    a.store.type(SYNC_DAYS[0], '晴天\n\n小猫', false); a.store.flush(SYNC_DAYS[0]);
    while (w.net.length) { w.net.shift()!.run(true); await flushMicro(); }
    b.store.type(SYNC_DAYS[0], '晴天', false); b.store.flush(SYNC_DAYS[0]);
    b.store.type(SYNC_DAYS[0], '雨天', false);
    while (w.net.length) { w.net.shift()!.run(true); await flushMicro(); }
    await settleAll(w, [a, b]);
    const srv = w.serverText(SYNC_DAYS[0]);
    expect(srv).toContain('晴天'); expect(srv).toContain('小猫'); expect(srv).toContain('雨天');
  } finally { w.db.close(); timers.restore(); }
};

describe('T164 two-device diary parity against real server rules', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('keeps every mark on the server, freezes box during composition and shows 正在保存… only with a live request or timer across 400 seeds', { meta: { guards: ['R392.25'] }, timeout: 45_000 }, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    await runIdenticalParagraphB4();
    let ran = 0;
    for (let seed = 1; seed <= 400; seed += 1) { await runSeed(seed); ran += 1; }
    expect(ran).toBe(400);
  });
});

void makeSyncApi;
