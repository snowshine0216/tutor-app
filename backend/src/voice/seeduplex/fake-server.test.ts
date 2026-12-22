import { describe, it, expect } from 'vitest';
import { WebSocket } from 'ws';
import { startFakeSeeduplex } from './fake-server';

const dial = (url: string) => new Promise<string>((done) => {
  const ws = new WebSocket(url);
  ws.once('open', () => { ws.terminate(); done('open'); });
  ws.once('error', (e: NodeJS.ErrnoException) => done(e.code ?? e.message));
});

describe('startFakeSeeduplex', () => {
  // A wildcard port-0 bind can get a port another process already holds on 127.0.0.1, which then answers our client.
  it('listens on 127.0.0.1 only, the address its url dials', async () => {
    const f = await startFakeSeeduplex();
    try {
      expect(await dial(f.url)).toBe('open');
      expect(await dial(f.url.replace('127.0.0.1', '[::1]'))).toBe('ECONNREFUSED');
    } finally { await f.stop(); }
  });
});
