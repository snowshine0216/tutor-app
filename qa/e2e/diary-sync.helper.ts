import { expect } from 'vitest';
import { getDiaryRange, putDiaryDay } from '../../backend/src/diary/store';
import { openDb, type Db } from '../../backend/src/store/db';
import { DiaryRequestError, type DiaryPutBody, type DiaryPutReply, type DiaryRange } from '../../web/src/diary/api';
import { diaryStatusMessage } from '../../web/src/diary/logic';
import { createDiaryStore } from '../../web/src/diary/store';

export const SYNC_DAYS = ['2026-12-28', '2026-12-29'] as const;
export const rng = (seed: number) => {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    const t = Math.imul(s ^ (s >>> 15), 1 | s);
    return (((t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t) >>> 0) / 4294967296;
  };
};

type NetJob = { dev: number; day: string; kind: 'get' | 'put'; keepalive?: boolean; text?: string; dead?: boolean; run: (settling?: boolean) => void };
type TimerTracker = {
  has: (dev: number, day: string) => boolean;
  withKey: <T>(key: string, fn: () => T) => T;
  restore: () => void;
};
export type Mark = { id: string; day: string; owner: number; deleted?: boolean };

export const makeTimerTracker = (): TimerTracker => {
  const map = new Map<unknown, string>();
  const current = { key: '' };
  const origSet = globalThis.setTimeout;
  const origClear = globalThis.clearTimeout;
  globalThis.setTimeout = Object.assign((fn: (...a: unknown[]) => void, ms?: number, ...args: unknown[]) => {
    const key = current.key;
    const holder: { id?: unknown } = {};
    holder.id = origSet(() => { map.delete(holder.id); fn(...args); }, ms);
    if (key) map.set(holder.id, key);
    return holder.id as ReturnType<typeof setTimeout>;
  }, origSet) as typeof setTimeout;
  globalThis.clearTimeout = ((id?: ReturnType<typeof setTimeout>) => { map.delete(id); origClear(id); }) as typeof clearTimeout;
  return {
    has: (dev, day) => [...map.values()].includes(`${dev}:${day}`),
    withKey: <T,>(key: string, fn: () => T) => { const prev = current.key; current.key = key; try { return fn(); } finally { current.key = prev; } },
    restore: () => { globalThis.setTimeout = origSet; globalThis.clearTimeout = origClear; },
  };
};

const extractMarks = (text: string): string[] => text.match(/⟪[^⟫]+⟫/g) ?? [];

export const makeSyncWorld = (seed: number, rand: () => number, timers: TimerTracker) => {
  const db: Db = openDb(':memory:');
  const net: NetJob[] = [];
  const openPuts = new Map<string, number>();
  const marks: Mark[] = [];
  const deleted = new Set<string>();
  let markSeq = 0;
  return {
    seed, db, rand, timers, net, openPuts, marks, deleted,
    nextMark: (prefix: string) => `⟪${prefix}-${++markSeq}⟫`,
    pick: <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)]!,
    serverText: (day: string) => getDiaryRange(db, day, day).days[0]?.text ?? '',
    bumpPut: (dev: number, day: string, delta: number) => {
      const k = `${dev}:${day}`;
      openPuts.set(k, (openPuts.get(k) ?? 0) + delta);
    },
  };
};
export type SyncWorld = ReturnType<typeof makeSyncWorld>;

const checkServerWrite = (w: SyncWorld, day: string, before: string, after: string, tag: string) => {
  for (const mark of extractMarks(before)) {
    if (w.deleted.has(mark)) continue;
    expect(after.includes(mark), `${tag} server wiped ${mark} on ${day}: ${JSON.stringify(after)}`).toBe(true);
  }
};

const executeRealPut = (
  w: SyncWorld, dev: number, day: string, body: DiaryPutBody, stepTag: string,
  job: NetJob, settling: boolean, resolve: (r: DiaryPutReply) => void, reject: (e: unknown) => void,
) => {
  if (!job.dead) w.bumpPut(dev, day, -1);
  if (!settling && !job.dead && w.rand() < 0.14) { reject(new DiaryRequestError(500)); return; }
  const before = w.serverText(day);
  const out = putDiaryDay(w.db, day, body);
  if (!out.ok) { if (!job.dead) reject(new DiaryRequestError(409, { code: 'too_long', text: out.text, version: out.version })); return; }
  checkServerWrite(w, day, before, out.value.text, stepTag);
  if (job.dead) return;
  if (!settling && w.rand() < 0.14) { reject(new DiaryRequestError(500)); return; }
  resolve(out.value);
};

export const makeSyncApi = (w: SyncWorld, dev: number, getTag: () => string) => ({
  get: (from: string, to: string) => new Promise<DiaryRange>((resolve, reject) => {
    const snap = getDiaryRange(w.db, from, to);
    const job: NetJob = {
      dev, day: from, kind: 'get',
      run: (settling) => { if (!job.dead) ( !settling && w.rand() < 0.15 ? reject(new Error('net')) : resolve(snap)); },
    };
    w.net.push(job);
  }),
  put: (day: string, body: DiaryPutBody, opts?: { keepalive?: boolean }) => new Promise<DiaryPutReply>((resolve, reject) => {
    w.bumpPut(dev, day, 1);
    const job: NetJob = {
      dev, day, kind: 'put', keepalive: Boolean(opts?.keepalive), text: body.text,
      run: (settling) => executeRealPut(w, dev, day, body, getTag(), job, Boolean(settling), resolve, reject),
    };
    w.net.push(job);
  }),
});

export const makeSyncDevice = (w: SyncWorld, dev: number, getTag: () => string) => ({
  dev, hidden: false, composing: false, composedText: '',
  store: createDiaryStore(makeSyncApi(w, dev, getTag), SYNC_DAYS[0]),
});
export type SyncDevice = ReturnType<typeof makeSyncDevice>;

export const insertAt = (cur: string, piece: string, rand: () => number): string => {
  if (!cur) return piece;
  const roll = rand();
  if (roll < 0.34) return `${piece}\n${cur}`;
  if (roll < 0.67) return `${cur}\n${piece}`;
  const mid = Math.floor(cur.length / 2);
  const safe = cur.lastIndexOf('⟫', mid);
  const cut = safe >= 0 ? safe + 1 : cur.length;
  return `${cur.slice(0, cut)}${piece}${cur.slice(cut)}`;
};

const checkDeviceDay = (w: SyncWorld, d: SyncDevice, day: string, tag: string) => {
  const entry = d.store.snapshot().entries[day];
  if (d.composing && d.store.snapshot().day === day) {
    expect(entry?.text ?? '', `${tag} box changed during composition on D${d.dev} ${day}`).toBe(d.composedText);
  }
  if (entry && diaryStatusMessage(entry) === '正在保存…') {
    const liveReq = (w.openPuts.get(`${d.dev}:${day}`) ?? 0) > 0;
    expect(liveReq || w.timers.has(d.dev, day), `${tag} false 正在保存… on D${d.dev} ${day}`).toBe(true);
  }
};

export const checkSyncInvariants = (w: SyncWorld, devs: SyncDevice[], tag: string) => {
  devs.forEach((d) => SYNC_DAYS.forEach((day) => checkDeviceDay(w, d, day, tag)));
  for (const m of w.marks) {
    if (m.deleted) continue;
    const srv = w.serverText(m.day);
    const boxes = devs.map((d) => d.store.snapshot().entries[m.day]?.text ?? '');
    const liveKeepalive = w.net.filter((j) => j.kind === 'put' && j.keepalive && j.day === m.day).map((j) => j.text ?? '');
    expect([srv, ...boxes, ...liveKeepalive].some((t) => t.includes(m.id)), `${tag} lost mark ${m.id} on ${m.day}`).toBe(true);
  }
};

export const checkSettledInvariants = (w: SyncWorld, devs: SyncDevice[], tag: string) => {
  for (const m of w.marks) {
    if (m.deleted) continue;
    const srv = w.serverText(m.day);
    if (srv.includes(m.id)) continue;
    const holders = devs.filter((d) => (d.store.snapshot().entries[m.day]?.text ?? '').includes(m.id));
    expect(holders.length, `${tag} settled lost mark ${m.id} on ${m.day}`).toBeGreaterThan(0);
    for (const d of holders) {
      const entry = d.store.snapshot().entries[m.day]!;
      const msg = diaryStatusMessage(entry);
      expect(msg === '已保存', `${tag} mark ${m.id} held only by box claiming 已保存 on D${d.dev} ${m.day}`).toBe(false);
    }
  }
};
