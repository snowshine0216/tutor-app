import { describe, expect, it } from 'vitest';
import { reserveFreePorts } from './free-ports';

describe('reserveFreePorts', () => {
  it('holds every socket open until all distinct non-8787 ports are chosen, then closes them all', { meta: { guards: ['R423.3'] } }, async () => {
    const queue = [8787, 9001, 9001, 9002, 9003];
    const events: string[] = [];
    const open = async () => {
      const port = queue.shift();
      if (port === undefined) throw new Error('empty queue');
      events.push(`open:${port}`);
      return { port, close: async () => { events.push(`close:${port}`); } };
    };
    expect(await reserveFreePorts(3, open)).toEqual([9001, 9002, 9003]);
    expect(events.slice(0, 5)).toEqual(['open:8787', 'open:9001', 'open:9001', 'open:9002', 'open:9003']);
    expect(events.slice(5).sort()).toEqual(['close:8787', 'close:9001', 'close:9001', 'close:9002', 'close:9003']);

    const [a, b] = await Promise.all([reserveFreePorts(3), reserveFreePorts(3)]);
    expect(a).toHaveLength(3);
    expect(b).toHaveLength(3);
    expect(new Set([...a, ...b]).size).toBe(6);
    expect([...a, ...b]).not.toContain(8787);
  });

  it('closes already opened sockets when a later bind fails', async () => {
    let closed = false;
    let calls = 0;
    const open = async () => {
      calls += 1;
      if (calls === 2) throw new Error('bind boom');
      return { port: 9100, close: async () => { closed = true; } };
    };
    await expect(reserveFreePorts(2, open)).rejects.toThrow('bind boom');
    expect(closed).toBe(true);
  });
});
