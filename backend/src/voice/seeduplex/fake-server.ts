// Test double: a local WebSocket server speaking the Seeduplex event protocol. Records what the client sent
// and replies through a script, e.g. session.create → session.created.
import { WebSocketServer, type WebSocket } from 'ws';

type Ev = Record<string, unknown> & { type: string };
export type FakeScript = (ev: Ev, reply: (out: object) => void, socket: WebSocket, connection: number) => void;

export const audioDelta = (bytes: number, v = 1) => ({ type: 'response.output_audio.delta', delta: Buffer.alloc(bytes, v).toString('base64') });
export const USAGE = {
  type: 'response.done',
  response: { usage: { input_token_details: { text_tokens: 100, audio_tokens: 20, cached_tokens_details: { text_tokens: 0, audio_tokens: 0 } }, output_token_details: { text_tokens: 10, audio_tokens: 50 } } },
};

// Default script: create/close handshakes, and speech_text_buffer.commit is spoken as two audio chunks.
export const defaultScript: FakeScript = (ev, reply) => {
  if (ev.type === 'session.create') reply({ type: 'session.created', session: { id: 'sess-1' } });
  if (ev.type === 'speech_text_buffer.commit') {
    reply({ type: 'response.output_audio.started' });
    reply(audioDelta(480, 1)); reply(audioDelta(480, 2));
    reply({ type: 'response.output_text.done', text: ev.text });
    reply({ type: 'response.output_audio.done' });
    reply(USAGE);
  }
  if (ev.type === 'session.close') reply({ type: 'session.closed' });
};

export const startFakeSeeduplex = async (script: FakeScript = defaultScript, o: { acceptDelayMs?: number } = {}) => {
  const verifyClient = o.acceptDelayMs
    ? (_: unknown, done: (ok: boolean) => void) => { setTimeout(() => done(true), o.acceptDelayMs); }
    : undefined;
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0, verifyClient });
  await new Promise<void>((r) => wss.once('listening', () => r()));
  wss.on('headers', (h) => h.push('X-Tt-Logid: fake-logid')); // like Doubao's upgrade response
  const received: Ev[] = [];
  const headers: Array<Record<string, unknown>> = [];
  let connections = 0;
  wss.on('connection', (socket, req) => {
    const n = connections++;
    headers.push(req.headers);
    socket.on('message', (data) => {
      const ev = JSON.parse(data.toString()) as Ev;
      received.push(ev);
      script(ev, (out) => socket.send(JSON.stringify(out)), socket, n);
    });
  });
  const { port } = wss.address() as { port: number };
  return {
    url: `ws://127.0.0.1:${port}`,
    received, headers,
    connections: () => connections,
    types: () => received.map((e) => e.type),
    stop: () => new Promise<void>((r) => { wss.clients.forEach((c) => c.terminate()); wss.close(() => r()); }),
  };
};
