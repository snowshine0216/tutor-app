// Evidence helpers for J11 next-read-listen (T107 review #15): a voice-socket proxy that can hold a connect, and the audit of
// every mic track generation against the page's read-aloud starts. The mic generations come from qa/e2e/journeys/mic.ts.
import { expect, type Page, type WebSocketRoute } from '@playwright/test';
import { auditHandoff, auditOneAtATime, type Log, type Mark } from '../mic-audit';

type RawPlayback = { start: number; end: number | null; webAudio?: boolean; chat?: boolean };
type RawLog = { tracks: Log['tracks']; playbacks: RawPlayback[] };
const readRaw = (page: Page): Promise<RawLog> => page.evaluate('({ tracks: window.__qaMic.tracks, playbacks: window.__qaMic.playbacks })') as Promise<RawLog>;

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

/** Marks where a step starts: later audits look only at what happened after it (raw index stays stable if entries are later flagged chat). */
export const mark = async (page: Page): Promise<Mark> => { const log = await readRaw(page); return { tracks: log.tracks.length, playbacks: log.playbacks.length }; };

/** Non-chat playbacks recorded after `from`. */
export const nonChatPlaybacksSince = async (page: Page, from: Mark): Promise<RawPlayback[]> =>
  (await readRaw(page)).playbacks.slice(from.playbacks).filter((p) => !p.chat);

/** Mic track generations opened after `from`. */
export const tracksSince = async (page: Page, from: Mark): Promise<Log['tracks']> =>
  (await readRaw(page)).tracks.slice(from.tracks);

/** Whether any non-chat Web Audio read-aloud entry occurred after `from`. */
export const usedWebAudioSince = async (page: Page, from: Mark): Promise<boolean> =>
  (await nonChatPlaybacksSince(page, from)).some((p) => Boolean(p.webAudio));

/** The mic handoff over every non-chat page playback since `from` (qa/e2e/mic-audit.ts): no live mic during any of them, the replacement opens after the last. */
export const expectRetiredBeforePlayback = async (page: Page, from: Mark, generations = 1) => {
  const raw = await readRaw(page);
  const log: Log = { tracks: raw.tracks, playbacks: raw.playbacks.slice(from.playbacks).filter((p) => !p.chat) };
  expect(auditHandoff(log, { tracks: from.tracks, playbacks: 0 }, generations), 'the mic handoff around the page read-aloud').toEqual([]);
};

/** Over the whole journey: no two mic tracks were ever live together; `live` of them are live now. */
export const expectOneMicAtATime = async (page: Page, live: number) => {
  expect(auditOneAtATime((await readRaw(page)).tracks, live), 'one mic at a time').toEqual([]);
};
