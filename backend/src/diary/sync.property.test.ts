import { describe, expect, it } from 'vitest';
import { openDb } from '../store/db';
import { getDiaryRange, putDiaryDay } from './store';

type Device = { id: string; lines: string[]; base: number; seq: number; kept: Set<string> };
type InFlight = { deviceId: string; text: string; base: number; seq: number };

const rng = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
};

const makeDevices = (count: number): Device[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `dev-${i}`, lines: [], base: 0, seq: 0, kept: new Set<string>(),
  }));

const mutateDevice = (rand: () => number, d: Device, counter: { n: number }): Device => {
  const roll = rand();
  if (roll < 0.7 || d.lines.length === 0) {
    counter.n += 1;
    const line = `L${d.id}-${counter.n}`;
    return { ...d, lines: [...d.lines, line], kept: new Set([...d.kept, line]) };
  }
  const idx = Math.floor(rand() * d.lines.length);
  const removed = d.lines[idx]!;
  const kept = new Set([...d.kept].filter((line) => line !== removed));
  return { ...d, lines: d.lines.filter((_, i) => i !== idx), kept };
};

const sendReq = (
  db: ReturnType<typeof openDb>, day: string, rand: () => number, devices: Device[], req: InFlight,
) => {
  const outcome = putDiaryDay(db, day, { text: req.text, base: req.base, writer: req.deviceId, seq: req.seq }, 1000);
  expect(outcome.ok).toBe(true);
  if (!outcome.ok || rand() < 0.35) return;
  const idx = devices.findIndex((d) => d.id === req.deviceId);
  const d = devices[idx]!;
  const mergedLines = outcome.value.text ? outcome.value.text.split(/\n+/) : [];
  // Mirror the real client: a delayed merged reply never drops lines typed locally after the request left.
  const keepLocal = outcome.value.merged ? [...new Set([...d.lines, ...mergedLines])] : d.lines;
  devices[idx] = { ...d, base: outcome.value.version, lines: keepLocal };
};

const stepQueue = (rand: () => number, devices: Device[], queue: readonly InFlight[], counter: { n: number }) => {
  const idx = Math.floor(rand() * devices.length);
  const next = mutateDevice(rand, devices[idx]!, counter);
  const req: InFlight = { deviceId: next.id, text: next.lines.join('\n'), base: next.base, seq: next.seq + 1 };
  devices[idx] = { ...next, seq: req.seq };
  return rand() < 0.3 ? [...queue, req, req] : [...queue, req];
};

const advanceOne = (
  db: ReturnType<typeof openDb>, day: string, rand: () => number, devices: Device[], queue: readonly InFlight[], counter: { n: number },
): readonly InFlight[] => {
  if (rand() < 0.55 || queue.length === 0) return stepQueue(rand, devices, queue, counter);
  const pos = Math.floor(rand() * queue.length);
  sendReq(db, day, rand, devices, queue[pos]!);
  return queue.filter((_, i) => i !== pos);
};

const runHistory = (seed: number) => {
  const db = openDb(':memory:');
  try {
    const rand = rng(seed);
    const devices = makeDevices(rand() < 0.5 ? 2 : 3);
    let queue: readonly InFlight[] = [];
    const counter = { n: 0 };
    const day = '2026-12-28';
    for (let step = 0; step < 30; step += 1) queue = advanceOne(db, day, rand, devices, queue, counter);
    queue.forEach((req) => sendReq(db, day, rand, devices, req));
    const stored = getDiaryRange(db, day, day).days[0]?.text ?? '';
    devices.forEach((d) => d.kept.forEach((line) => expect(stored, `seed=${seed} missing ${line}`).toContain(line)));
  } finally { db.close(); }
};

describe('diary concurrent sync property', () => {
  it('never drops any line typed and not deleted by its device across 200 seeded histories', () => {
    for (let seed = 1; seed <= 200; seed += 1) runHistory(seed);
  });
});
