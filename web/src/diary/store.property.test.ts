import { describe, expect, it } from 'vitest';
import { DiaryRequestError, type DiaryPutBody, type DiaryPutReply, type DiaryRange } from './api';
import { createDiaryStore } from './store';

type PendingPut = { day: string; body: DiaryPutBody; resolve: (r: DiaryPutReply) => void; reject: (e: unknown) => void };
type PendingGet = { resolve: (r: DiaryRange) => void; reject: (e: unknown) => void };

const rng = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
};

const flushMicro = () => new Promise<void>((r) => setTimeout(r, 0));

const runSeed = async (seed: number) => {
  const rand = rng(seed);
  const server = new Map<string, { text: string; version: number; writer: string; seq: number }>();
  const puts: PendingPut[] = [];
  const gets: PendingGet[] = [];
  const store = createDiaryStore({
    get: (from, to) => new Promise<DiaryRange>((resolve, reject) => {
      gets.push({
        resolve: (r) => resolve(r),
        reject,
      });
      void from; void to;
    }),
    put: (day, body) => new Promise<DiaryPutReply>((resolve, reject) => {
      puts.push({ day, body, resolve, reject });
    }),
  }, '2026-12-28');
  const applyPut = (p: PendingPut): DiaryPutReply => {
    const row = server.get(p.day);
    if (!row || p.body.base === row.version) {
      const next = { text: p.body.text, version: (row?.version ?? 0) + 1, writer: p.body.writer, seq: p.body.seq };
      server.set(p.day, next);
      return { day: p.day, text: next.text, version: next.version, merged: false };
    }
    if (p.body.writer === row.writer && p.body.seq <= row.seq) {
      return { day: p.day, text: row.text, version: row.version, merged: false };
    }
    if (p.body.writer === row.writer) {
      const next = { text: p.body.text, version: row.version + 1, writer: row.writer, seq: p.body.seq };
      server.set(p.day, next);
      return { day: p.day, text: next.text, version: next.version, merged: false };
    }
    const text = row.text.includes(p.body.text) ? row.text
      : p.body.text.includes(row.text) ? p.body.text : `${p.body.text}\n\n${row.text}`;
    const next = { text, version: row.version + 1, writer: '', seq: p.body.seq };
    server.set(p.day, next);
    return { day: p.day, text, version: next.version, merged: true };
  };
  let lastTyped = '';
  store.show('2026-12-28');
  for (let i = 0; i < 20; i += 1) {
    const roll = rand();
    if (roll < 0.4) {
      lastTyped = `S${seed}-L${i}`;
      store.type('2026-12-28', lastTyped, false);
      if (rand() < 0.7) store.flush('2026-12-28');
    } else if (roll < 0.7 && puts.length > 0) {
      const idx = Math.floor(rand() * puts.length);
      const [p] = puts.splice(idx, 1);
      const fail = rand() < 0.3;
      if (fail) p!.reject(new DiaryRequestError(500));
      else p!.resolve(applyPut(p!));
      await flushMicro();
    } else if (gets.length > 0) {
      const idx = Math.floor(rand() * gets.length);
      const [g] = gets.splice(idx, 1);
      const row = server.get('2026-12-28');
      if (rand() < 0.25) g!.reject(new Error('net'));
      else g!.resolve({ days: row ? [{ day: '2026-12-28', text: row.text, version: row.version }] : [] });
      await flushMicro();
    } else {
      store.retry('2026-12-28');
    }
  }
  while (gets.length > 0) {
    const g = gets.shift()!;
    const row = server.get('2026-12-28');
    g.resolve({ days: row ? [{ day: '2026-12-28', text: row.text, version: row.version }] : [] });
  }
  while (puts.length > 0) {
    const p = puts.shift()!;
    p.resolve(applyPut(p));
    await flushMicro();
  }
  store.flush('2026-12-28');
  if (store.snapshot().entries['2026-12-28']?.status === 'failed') store.retry('2026-12-28');
  while (puts.length > 0) {
    const p = puts.shift()!;
    p.resolve(applyPut(p));
    await flushMicro();
  }
  const final = store.snapshot().entries['2026-12-28']?.text ?? '';
  if (lastTyped) expect(final, `seed=${seed}`).toContain(lastTyped);
};

describe('diary store seeded property', () => {
  it('converges without losing the last typed text across 60 seeded histories', async () => {
    for (let seed = 1; seed <= 60; seed += 1) await runSeed(seed);
  });
});
