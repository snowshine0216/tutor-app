// Evidence helpers for J11 next-read-listen (T107 review #15): a voice-socket proxy that can hold a connect, and the audit of
// every mic track generation against the page's read-aloud starts. The mic generations come from qa/e2e/journeys/mic.ts.
import { expect, type Page, type WebSocketRoute } from '@playwright/test';
import { auditHandoff, auditOneAtATime, type Log, type Mark } from '../mic-audit';

const readLog = (page: Page): Promise<Log> => page.evaluate('({ tracks: window.__qaMic.tracks, playbacks: window.__qaMic.playbacks })') as Promise<Log>;

type Entry = { closed: boolean };

// A gate the proxy waits on before it connects: while held, a new socket stays "connecting".
const holdGate = () => {
  let pending: Promise<void> | null = null;
  let open: () => void = () => undefined;
  return {
    wait: () => pending,
    hold: () => { pending = new Promise<void>((ok) => { open = ok; }); },
    release: () => { pending = null; open(); },
  };
};

const relay = (entries: Entry[], gate: ReturnType<typeof holdGate>) => async (ws: WebSocketRoute) => {
  const entry = { closed: false };
  entries.push(entry);
  const queued: (string | Buffer)[] = [];
  let server: ReturnType<typeof ws.connectToServer> | undefined;
  ws.onMessage((m) => (server ? server.send(m) : queued.push(m)));
  ws.onClose(() => { entry.closed = true; void server?.close(); });
  await gate.wait();
  server = ws.connectToServer();
  server.onMessage((m) => ws.send(m));
  server.onClose(() => { entry.closed = true; void ws.close(); });
  queued.forEach((m) => server?.send(m));
  if (entry.closed) void server.close(); // the page gave up while it was held
};

/** Proxies the page's voice socket to the real server; `hold()` keeps the next connects in "connecting" until `release()`. */
export const voiceProxy = async (page: Page) => {
  const entries: Entry[] = [];
  const gate = holdGate();
  await page.routeWebSocket(/\/ws\/voice/, relay(entries, gate));
  return {
    total: () => entries.length,
    open: () => entries.filter((e) => !e.closed).length,
    hold: gate.hold,
    release: gate.release,
  };
};

/** Marks where a step starts: later audits look only at what happened after it. */
export const mark = async (page: Page): Promise<Mark> => { const log = await readLog(page); return { tracks: log.tracks.length, playbacks: log.playbacks.length }; };

/** The mic handoff over every page playback since `from` (qa/e2e/mic-audit.ts): no live mic during any of them, the replacement opens after the last. */
export const expectRetiredBeforePlayback = async (page: Page, from: Mark, generations = 1) => {
  expect(auditHandoff(await readLog(page), from, generations), 'the mic handoff around the page read-aloud').toEqual([]);
};

/** Over the whole journey: no two mic tracks were ever live together; `live` of them are live now. */
export const expectOneMicAtATime = async (page: Page, live: number) => {
  expect(auditOneAtATime((await readLog(page)).tracks, live), 'one mic at a time').toEqual([]);
};
