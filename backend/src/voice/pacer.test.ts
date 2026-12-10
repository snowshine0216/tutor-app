import { describe, it, expect, vi, afterEach } from 'vitest';
import { packetize, nextPacket, makePacer, MAX_QUEUE } from './pacer';

const bytes = (n: number, v = 1) => Buffer.alloc(n, v);

describe('packetize (browser chunks → 20 ms packets of 640 bytes)', () => {
  it('cuts whole packets and carries the rest', () => {
    const r = packetize(Buffer.alloc(0), bytes(1500));
    expect(r.packets.map((p) => p.length)).toEqual([640, 640]);
    expect(r.carry.length).toBe(220);
    const r2 = packetize(r.carry, bytes(420));
    expect(r2.packets.map((p) => p.length)).toEqual([640]);
    expect(r2.carry.length).toBe(0);
  });
});

describe('nextPacket', () => {
  it('takes the oldest packet, else silence to keep the stream alive, nothing while muted', () => {
    const q = [bytes(640, 7), bytes(640, 8)];
    const a = nextPacket(q, false);
    expect(a.packet?.[0]).toBe(7);
    expect(a.queue).toHaveLength(1);
    expect(q).toHaveLength(2); // input untouched
    expect(nextPacket([], false).packet).toEqual(Buffer.alloc(640));
    expect(nextPacket(q, true)).toEqual({ packet: null, queue: [] });
  });
});

describe('makePacer (one packet every 20 ms)', () => {
  afterEach(() => { vi.useRealTimers(); });
  it('sends at the real-time pace, drops the oldest audio past the queue limit, and stops', () => {
    vi.useFakeTimers();
    const sent: Buffer[] = [];
    const p = makePacer((b) => sent.push(b));
    p.push(bytes(640 * 3, 5));
    vi.advanceTimersByTime(60);
    expect(sent.map((b) => b[0])).toEqual([5, 5, 5]);
    vi.advanceTimersByTime(20);
    expect(sent[3]).toEqual(Buffer.alloc(640)); // silence keep-alive
    p.push(bytes(640 * (MAX_QUEUE + 5), 9));
    expect(p.queued()).toBe(MAX_QUEUE);
    p.setMuted(true);
    const before = sent.length;
    vi.advanceTimersByTime(100);
    expect(sent.length).toBe(before);
    p.stop();
  });
});
