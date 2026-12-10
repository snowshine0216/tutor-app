// Seeduplex WebSocket client (I/O edge). The API key is sent only in the X-Api-Key header and never logged.
import WebSocket from 'ws';
import { randomUUID } from 'node:crypto';
import { SEEDUPLEX_URL, parseServerEvent, sessionClose, type ServerEvent } from './events';

export type SeeduplexConn = {
  send: (ev: object) => void;
  close: (timeoutMs?: number) => Promise<void>;
  logId: () => string | undefined;
};

export type ConnectOptions = {
  apiKey: string;
  onEvent: (ev: ServerEvent, rawText: string) => void;
  onClose?: (code: number) => void;
  url?: string;
};

export const connectSeeduplex = (o: ConnectOptions): Promise<SeeduplexConn> =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(o.url ?? SEEDUPLEX_URL, { headers: { 'X-Api-Key': o.apiKey, 'X-Api-Connect-Id': randomUUID() } });
    let logId: string | undefined;
    let closedWaiter: (() => void) | undefined;
    ws.on('upgrade', (res) => { logId = String(res.headers['x-tt-logid'] ?? ''); });
    ws.on('unexpected-response', (_req, res) => reject(new Error(`Seeduplex HTTP ${res.statusCode} (logid ${res.headers['x-tt-logid'] ?? '-'})`)));
    ws.on('error', reject);
    ws.on('message', (data) => {
      const text = data.toString();
      const ev = parseServerEvent(text);
      if (ev.kind === 'sessionClosed') closedWaiter?.();
      o.onEvent(ev, text);
    });
    ws.on('close', (code) => { closedWaiter?.(); o.onClose?.(code); });
    ws.on('open', () => resolve({
      send: (ev) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(ev)); },
      logId: () => logId,
      close: (timeoutMs = 3000) => new Promise<void>((done) => {
        if (ws.readyState !== WebSocket.OPEN) return done();
        const finish = () => { clearTimeout(t); ws.close(); done(); };
        const t = setTimeout(finish, timeoutMs);
        closedWaiter = finish;
        ws.send(JSON.stringify(sessionClose()));
      }),
    }));
  });
