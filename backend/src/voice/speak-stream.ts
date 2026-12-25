// Shared in-progress read-aloud clips: one producer per (text, voice, speed), replayed from chunk 0 to every reader.
// A departing reader never stops the producer; complete clips cache once, incomplete clips never cache, usage records once.
import { spokenBlanks } from '@tutor/shared';
import type { VoiceProvider, VoiceSession } from './types';
import { OUTPUT_RATE, type VoiceUsage } from './seeduplex/events';
import { READ_ALOUD } from './persona';
import { DEFAULT_SPEAK_LIMITS, type SpeakInput, type SpeakLimits } from './speak';
import { speakKey } from './speak-cache';
import { wavFromPcm } from './wav';

type SpeakHooks = {
  onCache: (input: SpeakInput, wav: Buffer) => void;
  onUsage: (usage: VoiceUsage) => void;
};

type Reader = {
  onChunk?: (chunk: Buffer) => void;
  onEnd?: () => void;
  onError?: (err: Error) => void;
};

type SpeakSubscription = {
  onChunk: (fn: (chunk: Buffer) => void) => SpeakSubscription;
  onEnd: (fn: () => void) => SpeakSubscription;
  onError: (fn: (err: Error) => void) => SpeakSubscription;
  unsubscribe: () => void;
};

type ClipState = 'waiting' | 'streaming' | 'done' | 'failed';
type Timers = { first?: ReturnType<typeof setTimeout>; idle?: ReturnType<typeof setTimeout>; total?: ReturnType<typeof setTimeout> };
type Clip = {
  state: ClipState;
  error: Error | null;
  chunks: Map<number, Buffer>;
  readers: Set<Reader>;
  timers: Timers;
  session: VoiceSession | null;
  usageRecorded: boolean;
  fail: (err: Error) => void;
};

const clearTimers = (t: Timers) => { clearTimeout(t.first); clearTimeout(t.idle); clearTimeout(t.total); };
const closeQuietly = (s: VoiceSession | null) => { if (s) void s.close().catch(() => undefined); };
const safeCall = (fn: () => void) => { try { fn(); } catch { /* reader closed */ } };

const replayChunks = (chunks: Map<number, Buffer>, fn: (c: Buffer) => void) => {
  for (let i = 0; i < chunks.size; i += 1) {
    const chunk = chunks.get(i);
    if (chunk) safeCall(() => fn(chunk));
  }
};

const armStartTimers = (clip: Clip, cfg: Required<SpeakLimits>) => {
  clip.timers.first = setTimeout(() => clip.fail(new Error('read-aloud timed out waiting for first audio')), cfg.firstAudioMs);
  clip.timers.total = setTimeout(() => clip.fail(new Error('read-aloud timed out after maximum length')), cfg.maxTotalMs);
  clip.timers.first.unref?.();
  clip.timers.total.unref?.();
};

const resetIdleTimer = (clip: Clip, cfg: Required<SpeakLimits>) => {
  clearTimeout(clip.timers.first);
  clearTimeout(clip.timers.idle);
  clip.timers.idle = setTimeout(() => clip.fail(new Error('read-aloud timed out waiting for audio')), cfg.idleAudioMs);
  clip.timers.idle.unref?.();
};

const finishClip = (clip: Clip, input: SpeakInput, hooks: SpeakHooks, remove: () => void) => {
  if (clip.state === 'done' || clip.state === 'failed') return;
  if (clip.chunks.size === 0) return clip.fail(new Error('read-aloud produced no audio'));
  clearTimers(clip.timers);
  clip.state = 'done';
  remove();
  const wav = wavFromPcm(Buffer.concat([...clip.chunks.values()]), OUTPUT_RATE);
  safeCall(() => hooks.onCache(input, wav));
  clip.readers.forEach((r) => { if (r.onEnd) safeCall(r.onEnd); });
  closeQuietly(clip.session);
};

const failClip = (clip: Clip, err: Error, remove: () => void) => {
  if (clip.state === 'done' || clip.state === 'failed') return;
  clearTimers(clip.timers);
  clip.state = 'failed';
  clip.error = err;
  remove();
  clip.readers.forEach((r) => { if (r.onError) safeCall(() => r.onError?.(err)); });
  closeQuietly(clip.session);
};

const recordOnce = (clip: Clip, u: VoiceUsage, hooks: SpeakHooks) => {
  if (clip.usageRecorded) return;
  clip.usageRecorded = true;
  safeCall(() => hooks.onUsage(u));
};

const startProducer = (clip: Clip, input: SpeakInput, provider: VoiceProvider, hooks: SpeakHooks, cfg: Required<SpeakLimits>, remove: () => void) => {
  const onAudio = (chunk: Buffer) => {
    if (clip.state === 'done' || clip.state === 'failed' || !chunk.length) return;
    clip.state = 'streaming';
    resetIdleTimer(clip, cfg);
    clip.chunks.set(clip.chunks.size, chunk);
    clip.readers.forEach((r) => { if (r.onChunk) safeCall(() => r.onChunk?.(chunk)); });
  };
  armStartTimers(clip, cfg);
  const events = {
    audio: onAudio,
    audioDone: () => finishClip(clip, input, hooks, remove),
    usage: (u: VoiceUsage) => { recordOnce(clip, u, hooks); finishClip(clip, input, hooks, remove); },
    error: (m: string) => failClip(clip, new Error(m), remove),
  };
  void provider.open({ instructions: READ_ALOUD, voice: input.voice, speed: input.speed, muted: true }, events)
    .then((s) => { if (clip.state === 'failed' || clip.state === 'done') return closeQuietly(s); clip.session = s; s.say(spokenBlanks(input.text)); })
    .catch((e) => failClip(clip, e instanceof Error ? e : new Error(String(e)), remove));
};

const makeSubscription = (clip: Clip): SpeakSubscription => {
  const reader: Reader = {};
  clip.readers.add(reader);
  const sub: SpeakSubscription = {
    onChunk: (fn) => { replayChunks(clip.chunks, fn); reader.onChunk = fn; return sub; },
    onEnd: (fn) => { if (clip.state === 'done') safeCall(fn); else reader.onEnd = fn; return sub; },
    onError: (fn) => { if (clip.state === 'failed' && clip.error) safeCall(() => fn(clip.error!)); else reader.onError = fn; return sub; },
    unsubscribe: () => { clip.readers.delete(reader); },
  };
  return sub;
};

const makeClip = (remove: () => void): Clip => {
  const clip: Clip = {
    state: 'waiting', error: null, chunks: new Map(), readers: new Set(), timers: {}, session: null, usageRecorded: false,
    fail: (err) => failClip(clip, err, remove),
  };
  return clip;
};

export const createSpeakHub = (o: { limits?: SpeakLimits } = {}) => {
  const cfg = { ...DEFAULT_SPEAK_LIMITS, ...o.limits };
  const active = new Map<string, Clip>();
  const ensureClip = (key: string, input: SpeakInput, provider: VoiceProvider, hooks: SpeakHooks): Clip => {
    const existing = active.get(key);
    if (existing) return existing;
    const remove = () => { if (active.get(key) === clip) active.delete(key); };
    const clip = makeClip(remove);
    active.set(key, clip);
    startProducer(clip, input, provider, hooks, cfg, remove);
    return clip;
  };
  return {
    subscribe: (input: SpeakInput, provider: VoiceProvider, hooks: SpeakHooks): SpeakSubscription => makeSubscription(ensureClip(speakKey(input), input, provider, hooks)),
    activeCount: () => active.size,
    shutdown: () => { [...active.values()].forEach((c) => c.fail(new Error('server shutting down'))); },
  };
};

export type SpeakHub = ReturnType<typeof createSpeakHub>;
