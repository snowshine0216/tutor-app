import { PassThrough } from 'node:stream';
import type { FastifyBaseLogger, FastifyReply } from 'fastify';
import { unavailable, unavailableReply } from './brain-errors';

const KEEP_ALIVE_MS = 15_000;
const JSON_CONTENT_TYPE = 'application/json; charset=utf-8';
const STREAM_CACHE_CONTROL = 'no-store, no-transform';

type State = {
  closed: boolean;
  stream: PassThrough | null;
  waitTimer: ReturnType<typeof setTimeout> | null;
  beatTimer: ReturnType<typeof setInterval> | null;
};

const clearTimers = (state: State) => {
  if (state.waitTimer) clearTimeout(state.waitTimer);
  if (state.beatTimer) clearInterval(state.beatTimer);
  state.waitTimer = null;
  state.beatTimer = null;
};

const endStream = (state: State, payload: unknown) => {
  const { stream } = state;
  if (state.closed || !stream || stream.destroyed || stream.writableEnded) return;
  stream.end(JSON.stringify(payload));
};

const lateFailureBody = (e: unknown, log: FastifyBaseLogger) => {
  const mapped = unavailableReply(e);
  if (mapped) return { failedStatus: mapped.status, ...mapped.body };
  log.error({ err: e }, 'keep-alive handler failed');
  return { failedStatus: 500, code: 'internal_error', message: 'Internal Server Error' };
};

const openStream = (reply: FastifyReply, state: State, intervalMs: number) => {
  const stream = new PassThrough();
  stream.write(' ');
  state.stream = stream;
  state.beatTimer = setInterval(() => {
    if (!state.closed && !stream.destroyed && !stream.writableEnded) stream.write(' ');
  }, intervalMs);
  return reply
    .code(200)
    .header('content-type', JSON_CONTENT_TYPE)
    .header('cache-control', STREAM_CACHE_CONTROL)
    .send(stream);
};

const attachClose = (reply: FastifyReply, state: State, onAbort: () => void) => {
  const onClose = () => {
    if (reply.raw.writableEnded) { clearTimers(state); return; }
    if (state.closed) return;
    state.closed = true;
    clearTimers(state);
    if (state.stream) state.stream.destroy();
    else reply.hijack();
    onAbort();
  };
  reply.raw.once('close', onClose);
  return () => {
    clearTimers(state);
    reply.raw.off('close', onClose);
  };
};

const handleSuccess = (
  state: State,
  cleanup: () => void,
  resolve: (v: unknown) => void,
) => (value: unknown) => {
  cleanup();
  if (state.stream) { endStream(state, value); return; }
  if (state.closed) return;
  state.closed = true;
  resolve(value);
};

const handleFailure = (
  reply: FastifyReply,
  state: State,
  cleanup: () => void,
  resolve: (v: unknown) => void,
  reject: (e: unknown) => void,
) => (err: unknown) => {
  cleanup();
  if (state.stream) { endStream(state, lateFailureBody(err, reply.log)); return; }
  if (state.closed) return;
  state.closed = true;
  try { resolve(unavailable(reply, err)); } catch (unmapped) { reject(unmapped); }
};

export const sendWithKeepAlive = (
  reply: FastifyReply,
  work: Promise<unknown>,
  intervalMs = KEEP_ALIVE_MS,
): Promise<unknown> =>
  new Promise((resolve, reject) => {
    const state: State = { closed: false, stream: null, waitTimer: null, beatTimer: null };
    const cleanup = attachClose(reply, state, () => resolve(reply));
    state.waitTimer = setTimeout(() => {
      state.waitTimer = null;
      if (!state.closed) resolve(openStream(reply, state, intervalMs));
    }, intervalMs);
    work.then(
      handleSuccess(state, cleanup, resolve),
      handleFailure(reply, state, cleanup, resolve, reject),
    );
  });
