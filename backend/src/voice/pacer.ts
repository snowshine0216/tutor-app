// Seeduplex needs input audio at the real-time pace: one 20 ms packet (640 bytes) every 20 ms. Faster or
// slower triggers a server error, and a silent gap times the session out (docs/vendor/doubao-seeduplex-must-read.md).
// Browser chunks arrive bursty, so they are re-paced here; silence fills gaps; nothing is sent while muted.
import { PACKET_BYTES } from './seeduplex/events';

export const TICK_MS = 20;
export const MAX_QUEUE = 50; // 1 s of audio; older audio is dropped so the conversation never lags behind

const SILENCE = Buffer.alloc(PACKET_BYTES);

export const packetize = (carry: Buffer, chunk: Buffer): { packets: Buffer[]; carry: Buffer } => {
  const all = Buffer.concat([carry, chunk]);
  const whole = Math.floor(all.length / PACKET_BYTES);
  const packets = Array.from({ length: whole }, (_, i) => all.subarray(i * PACKET_BYTES, (i + 1) * PACKET_BYTES));
  return { packets, carry: all.subarray(whole * PACKET_BYTES) };
};

export const nextPacket = (queue: readonly Buffer[], muted: boolean): { packet: Buffer | null; queue: Buffer[] } => {
  if (muted) return { packet: null, queue: [] };
  if (!queue.length) return { packet: SILENCE, queue: [] };
  return { packet: queue[0], queue: queue.slice(1) };
};

export type Pacer = { push: (chunk: Buffer) => void; setMuted: (m: boolean) => void; queued: () => number; stop: () => void };

// I/O edge: the timer and the small mutable queue live only inside this closure.
export const makePacer = (send: (packet: Buffer) => void): Pacer => {
  let state: { queue: Buffer[]; carry: Buffer; muted: boolean } = { queue: [], carry: Buffer.alloc(0), muted: false };
  const timer = setInterval(() => {
    const r = nextPacket(state.queue, state.muted);
    state = { ...state, queue: r.queue };
    if (r.packet) send(r.packet);
  }, TICK_MS);
  return {
    push: (chunk) => {
      if (state.muted) return;
      const r = packetize(state.carry, chunk);
      state = { ...state, carry: r.carry, queue: [...state.queue, ...r.packets].slice(-MAX_QUEUE) };
    },
    setMuted: (m) => { state = { ...state, muted: m, queue: [], carry: Buffer.alloc(0) }; },
    queued: () => state.queue.length,
    stop: () => clearInterval(timer),
  };
};
