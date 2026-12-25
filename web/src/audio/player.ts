// Playback edge: 24 kHz int16 chunks from the relay, scheduled back to back; flush() on barge-in.
import { int16ToFloat, normalizeSpeech, PLAY_RATE } from './pcm';
import { nextSlot } from './schedule';

export type Player = { play: (pcm: ArrayBuffer) => void; flush: () => void; playing: () => boolean; remaining: () => number };

export const makePlayer = (ctx: AudioContext, onPlaying: (on: boolean) => void): Player => {
  // I/O edge: what is scheduled, and until when.
  let until = 0;
  const live = new Set<AudioBufferSourceNode>();

  const play = (pcm: ArrayBuffer) => {
    const samples = new Int16Array(pcm, 0, Math.floor(pcm.byteLength / 2));
    if (!samples.length) return;
    const buf = ctx.createBuffer(1, samples.length, PLAY_RATE);
    buf.getChannelData(0).set(normalizeSpeech(int16ToFloat(samples)));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const slot = nextSlot(ctx.currentTime, until, buf.duration);
    src.start(slot.start);
    until = slot.end;
    live.add(src);
    if (live.size === 1) onPlaying(true);
    src.onended = () => { live.delete(src); if (!live.size) onPlaying(false); };
  };

  const flush = () => {
    live.forEach((s) => { s.onended = null; try { s.stop(); } catch { /* not started yet */ } });
    const was = live.size > 0;
    live.clear();
    until = 0;
    if (was) onPlaying(false);
  };

  return { play, flush, playing: () => live.size > 0, remaining: () => (live.size > 0 ? Math.max(0, until - ctx.currentTime) : 0) };
};
