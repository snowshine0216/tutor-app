// Streaming read-aloud pump (pure, injected edges): ~0.5 s start buffer, >=200 ms playback blocks,
// frozen-clock drain timeout, non-WAV errors and iPad fallback.
import { makeWavStreamParser, wavBlobFromPcm, WavFormatError } from './wav-stream';
import type { Playing, ReaderDeps, ReadResponse } from './reader';

const DRAIN_GRACE_MS = 5_000;
const PREBUFFER_S = 0.5;
const MIN_BLOCK_S = 0.2;

export const drainTimeoutMs = (remainingSec: number): number =>
  Math.max(0, Math.ceil(remainingSec * 1000)) + DRAIN_GRACE_MS;

const minBytes = (rate: number, sec: number): number => Math.max(2, Math.round(rate * sec) * 2);

const joinBuffers = (chunks: readonly ArrayBuffer[]): ArrayBuffer => {
  const total = chunks.reduce((n, c) => n + c.byteLength, 0);
  const out = new Uint8Array(total);
  chunks.reduce((off, c) => { out.set(new Uint8Array(c), off); return off + c.byteLength; }, 0);
  return out.buffer;
};

type StreamHandle = {
  isCurrent: () => boolean;
  onAudio: () => void;
  clearTimers: () => void;
  armDrain: (ms: number, fn: () => void) => void;
  start: () => void;
  end: (outcome: 'completed' | 'error') => void;
  noSound: () => void;
  fallback: () => void;
  setPlaying: (p: Playing) => void;
};

type SinkState = {
  player: ReturnType<ReaderDeps['createStreamPlayer']> | null;
  running: boolean; started: boolean; saw: boolean; drained: boolean; buffered: ArrayBuffer[]; bytes: number;
};

const flushSink = (st: SinkState, h: StreamHandle) => {
  if (!st.buffered.length) return;
  if (!st.started) { st.started = true; h.start(); }
  const block = joinBuffers(st.buffered);
  st.buffered = [];
  st.bytes = 0;
  st.player?.play(block);
};

const pushSink = (st: SinkState, pcm: ArrayBuffer, d: ReaderDeps, h: StreamHandle, rate: number) => {
  st.saw = true;
  if (!st.player) {
    st.player = d.createStreamPlayer(
      rate,
      () => { st.drained = true; d.audioSession.restore(); h.end('completed'); },
      () => { st.drained = true; d.audioSession.restore(); h.end('error'); },
    );
    st.running = st.player.isAudioRunning();
    if (st.running) d.audioSession.enter();
  }
  st.buffered = [...st.buffered, pcm];
  st.bytes += pcm.byteLength;
  if (!st.running) return;
  const threshold = minBytes(rate, st.started ? MIN_BLOCK_S : PREBUFFER_S);
  if (st.bytes >= threshold) flushSink(st, h);
};

const completeSink = (st: SinkState, rate: number, d: ReaderDeps, h: StreamHandle, stop: () => void) => {
  if (!st.running || !st.player) {
    h.start();
    const failPlay = () => { if (h.isCurrent()) h.noSound(); h.end('error'); };
    h.setPlaying(d.play(wavBlobFromPcm(st.buffered, rate), () => h.end('completed'), failPlay));
    return;
  }
  flushSink(st, h);
  st.player.finish();
  if (!st.drained) {
    const ms = drainTimeoutMs(st.player.remainingSeconds?.() ?? 0);
    h.armDrain(ms, () => { if (!h.isCurrent() || st.drained) return; stop(); h.end('error'); });
  }
};

const handleFail = (err: unknown, st: SinkState, cancel: () => void, d: ReaderDeps, h: StreamHandle) => {
  if (!h.isCurrent()) return;
  h.clearTimers(); cancel();
  st.player?.stop(); d.audioSession.restore();
  if (err instanceof WavFormatError || st.saw) h.end('error');
  else h.fallback();
};

export const pumpReadStream = (res: Extract<ReadResponse, { kind: 'stream' }>, d: ReaderDeps, h: StreamHandle) => {
  const parser = makeWavStreamParser();
  const st: SinkState = { player: null, running: true, started: false, saw: false, drained: false, buffered: [], bytes: 0 };
  const stop = () => { st.player?.stop(); d.audioSession.restore(); };
  h.setPlaying({ stop: () => { res.cancel(); stop(); } });
  const next = () => res.read().then((step) => {
    if (!h.isCurrent()) return res.cancel();
    if (step.done) {
      h.clearTimers();
      if (!parser.finish()) { stop(); h.end('error'); return; }
      return completeSink(st, parser.sampleRate(), d, h, stop);
    }
    const chunks = parser.feed(step.value);
    if (chunks.length) { h.onAudio(); chunks.forEach((c) => pushSink(st, c, d, h, parser.sampleRate())); }
    next();
  }).catch((err) => handleFail(err, st, res.cancel, d, h));
  next();
};
