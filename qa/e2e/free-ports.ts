// I/O edge: hold sockets open until every requested free loopback port is reserved, so one run never repeats a port
// and never picks the family app's port (8787).
import { createServer, type Server } from 'node:net';
import { FAMILY_PORT } from './identity';

export type HeldPort = { port: number; close: () => Promise<void> };

const listenOnce = (): Promise<HeldPort> => new Promise((resolve, reject) => {
  const srv: Server = createServer().once('error', reject).listen(0, '127.0.0.1', () => {
    const { port } = srv.address() as { port: number };
    resolve({ port, close: () => new Promise((done) => srv.close(() => done())) });
  });
});

export const reserveFreePorts = async (count: number, open: () => Promise<HeldPort> = listenOnce): Promise<number[]> => {
  if (!Number.isInteger(count) || count < 1) throw new Error(`expected positive integer port count, got ${count}`);
  const held: HeldPort[] = [];
  const chosen: number[] = [];
  const limit = count + 16;
  try {
    while (chosen.length < count && held.length < limit) {
      const slot = await open();
      held.push(slot);
      if (slot.port !== FAMILY_PORT && !chosen.includes(slot.port)) chosen.push(slot.port);
    }
    if (chosen.length < count) throw new Error(`could not reserve ${count} distinct free ports`);
    return chosen;
  } finally {
    await Promise.all(held.map((slot) => slot.close()));
  }
};
