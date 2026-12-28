import { describe, expect, it } from 'vitest';
import { DiaryRequestError, type DiaryPutBody, type DiaryPutReply, type DiaryRange } from './api';
import { createDiaryStore } from './store';

type Row = { text: string; version: number; writer: string; seq: number };
type PendingPut = { day: string; body: DiaryPutBody; resolve: (r: DiaryPutReply) => void; reject: (e: unknown) => void };
type PendingGet = { resolve: (r: DiaryRange) => void; reject: (e: unknown) => void };
type Sim = {
  server: Map<string, Row>; puts: PendingPut[]; gets: PendingGet[];
  store: ReturnType<typeof createDiaryStore>; rand: () => number; lastTyped: string;
};

const rng = (seed: number) => {
  let state = seed >>> 0;
  return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 0x1_0000_0000; };
};

const flushMicro = () => new Promise<void>((r) => setTimeout(r, 0));

const applyPut = (server: Map<string, Row>, p: PendingPut): DiaryPutReply => {
  const row = server.get(p.day);
  if (!row || p.body.base === row.version || (p.body.writer === row.writer && p.body.seq > row.seq)) {
    const next = { text: p.body.text, version: (row?.version ?? 0) + 1, writer: p.body.writer, seq: p.body.seq };
    server.set(p.day, next);
    return { day: p.day, text: next.text, version: next.version, merged: false };
  }
  if (p.body.writer === row.writer) return { day: p.day, text: row.text, version: row.version, merged: false };
  const text = row.text.includes(p.body.text) ? row.text
    : p.body.text.includes(row.text) ? p.body.text : `${p.body.text}\n\n${row.text}`;
  server.set(p.day, { text, version: row.version + 1, writer: '', seq: p.body.seq });
  return { day: p.day, text, version: row.version + 1, merged: true };
};

const makeSim = (seed: number): Sim => {
  const puts: PendingPut[] = [];
  const gets: PendingGet[] = [];
  const store = createDiaryStore({
    get: () => new Promise<DiaryRange>((resolve, reject) => { gets.push({ resolve, reject }); }),
    put: (day, body) => new Promise<DiaryPutReply>((resolve, reject) => { puts.push({ day, body, resolve, reject }); }),
  }, '2026-12-28');
  return { server: new Map(), puts, gets, store, rand: rng(seed), lastTyped: '' };
};

const settleOnePut = async (sim: Sim) => {
  const [p] = sim.puts.splice(Math.floor(sim.rand() * sim.puts.length), 1);
  if (sim.rand() < 0.3) p!.reject(new DiaryRequestError(500));
  else p!.resolve(applyPut(sim.server, p!));
  await flushMicro();
};

const settleOneGet = async (sim: Sim) => {
  const [g] = sim.gets.splice(Math.floor(sim.rand() * sim.gets.length), 1);
  const row = sim.server.get('2026-12-28');
  if (sim.rand() < 0.25) g!.reject(new Error('net'));
  else g!.resolve({ days: row ? [{ day: '2026-12-28', text: row.text, version: row.version }] : [] });
  await flushMicro();
};

const stepSim = async (sim: Sim, seed: number, i: number) => {
  const roll = sim.rand();
  if (roll < 0.4) {
    sim.lastTyped = `S${seed}-L${i}`;
    sim.store.type('2026-12-28', sim.lastTyped, false);
    if (sim.rand() < 0.7) sim.store.flush('2026-12-28');
    return;
  }
  if (roll < 0.7 && sim.puts.length > 0) return settleOnePut(sim);
  if (sim.gets.length > 0) return settleOneGet(sim);
  sim.store.retry('2026-12-28');
};

const drainSim = async (sim: Sim) => {
  while (sim.gets.length > 0) {
    const row = sim.server.get('2026-12-28');
    sim.gets.shift()!.resolve({ days: row ? [{ day: '2026-12-28', text: row.text, version: row.version }] : [] });
  }
  while (sim.puts.length > 0) {
    const p = sim.puts.shift()!;
    p.resolve(applyPut(sim.server, p));
    await flushMicro();
  }
};

const runSeed = async (seed: number) => {
  const sim = makeSim(seed);
  sim.store.show('2026-12-28');
  for (let i = 0; i < 20; i += 1) await stepSim(sim, seed, i);
  await drainSim(sim);
  sim.store.flush('2026-12-28');
  if (sim.store.snapshot().entries['2026-12-28']?.status === 'failed') sim.store.retry('2026-12-28');
  await drainSim(sim);
  if (sim.lastTyped) expect(sim.store.snapshot().entries['2026-12-28']?.text ?? '', `seed=${seed}`).toContain(sim.lastTyped);
};

describe('diary store seeded property', () => {
  it('converges without losing the last typed text across 60 seeded histories', async () => {
    for (let seed = 1; seed <= 60; seed += 1) await runSeed(seed);
  });
});
