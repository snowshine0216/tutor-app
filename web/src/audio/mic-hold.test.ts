import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openMic } from './mic';
import { openTalkMic } from '../voice/talk-mic';

type WorkletMsg = { buf: Float32Array; hold: number };
type TapInst = { port: { onmessage: ((e: { data: unknown }) => void) | null; postMessage: (m: WorkletMsg) => void }; process: (inputs: Float32Array[][]) => boolean };

const loadWorkletClass = () => {
  const match = readFileSync(new URL('./mic.ts', import.meta.url), 'utf8').match(/const WORKLET = `([\s\S]*?)`;/);
  if (!match) throw new Error('WORKLET source not found');
  let Registered: (new () => TapInst) | undefined;
  class Base { port = { onmessage: null as ((e: { data: unknown }) => void) | null, postMessage: (_m: WorkletMsg) => {} }; }
  new Function('AudioWorkletProcessor', 'sampleRate', 'registerProcessor', match[1]!)(Base, 16_000, (_n: string, cls: typeof Registered) => { Registered = cls; });
  if (!Registered) throw new Error('MicTap was not registered');
  return Registered;
};

const makeFakeNodeClass = (TapClass: new () => TapInst, queued: WorkletMsg[], ref: { tap?: TapInst; onMsg: ((e: { data: unknown }) => void) | null }) =>
  class FakeNode {
    port = {
      set onmessage(fn: typeof ref.onMsg) { ref.onMsg = fn; },
      get onmessage() { return ref.onMsg; },
      postMessage: (msg: unknown) => { ref.tap?.port.onmessage?.({ data: msg }); },
    };
    constructor() { ref.tap = new TapClass(); ref.tap.port.postMessage = (m) => { queued.push(m); }; }
    connect() {}
    disconnect() {}
  };

const setupFakeAudio = (sampleRate = 16_000) => {
  const queued: WorkletMsg[] = [];
  const ref: { tap?: TapInst; onMsg: ((e: { data: unknown }) => void) | null } = { onMsg: null };
  vi.stubGlobal('AudioWorkletNode', makeFakeNodeClass(loadWorkletClass(), queued, ref));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => {} }] }) } });
  const urls = [vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:t'), vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})];
  const ctx = {
    state: 'running', sampleRate, destination: {},
    audioWorklet: { addModule: async () => undefined },
    createMediaStreamSource: () => ({ connect: () => {}, disconnect: () => {} }),
    resume: async () => undefined, close: async () => undefined,
  } as unknown as AudioContext;
  return {
    ctx, queued,
    process: (ch: Float32Array) => ref.tap!.process([[ch]]),
    flushPort: () => { while (queued.length) ref.onMsg?.({ data: queued.shift()! }); },
    restore: () => urls.forEach((s) => s.mockRestore()),
  };
};

const flush = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); };
const makeWave = (n: number, amp: number) => Float32Array.from({ length: n }, (_, i) => (i % 2 === 0 ? amp : -amp));
const soundIn = (queued: WorkletMsg[]) => queued.flatMap((m) => Array.from(m.buf)).filter((v) => v !== 0).length;
const nonZeroOf = (frames: Int16Array[]) => frames.flatMap((f) => Array.from(f)).filter((s) => s !== 0).length;

const openReadyTalkMic = async (sampleRate = 16_000) => {
  const audio = setupFakeAudio(sampleRate);
  const mic = openTalkMic({ createCtx: () => audio.ctx, setSession: () => {}, openMic });
  await flush();
  expect(mic.status()).toBe('ready');
  return { audio, mic };
};

describe('B1 capture-time hold boundary (T189 QUIET)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('drops partially filled and queued pre-press 20 ms buffers and resets 16 kHz carry', { meta: { guards: ['R410.1'] } }, async () => {
    const { audio, mic } = await openReadyTalkMic(16_000);
    audio.process(makeWave(480, 0.8)); // 1 queued 20 ms buffer + 1 half-filled buffer
    mic.begin();
    audio.process(new Float32Array(640));
    audio.flushPort();
    const { frames, samples } = mic.end();
    expect([samples >= 320, nonZeroOf(frames)]).toEqual([true, 0]);
    mic.close(); audio.restore();
  });

  it('resets 16 kHz carry at begin() so pre-press leftover samples cannot enter the next hold', async () => {
    const { audio, mic } = await openReadyTalkMic(48_000);
    audio.process(makeWave(300, 0.9)); audio.process(makeWave(300, 0.9));
    audio.flushPort();
    mic.begin();
    audio.process(new Float32Array(1280));
    audio.flushPort();
    const { frames, samples } = mic.end();
    expect([samples >= 320, nonZeroOf(frames)]).toEqual([true, 0]);
    mic.close(); audio.restore();
  });

  // The worklet also mutes the first 50 ms after opening; 100 ms of silence lets that pass, so the tone below is real sound.
  it('drops audible pre-press sound, queued and half filled, at 16 and 48 kHz', { meta: { guards: ['R409.11'] } }, async () => {
    const heldAfter = async (rate: number, tone: number) => {
      const { audio, mic } = await openReadyTalkMic(rate);
      audio.process(new Float32Array(rate / 10));
      audio.process(makeWave(tone, 0.8));
      const before = soundIn(audio.queued); // the rest of the tone is still in the half-filled buffer
      mic.begin();
      audio.process(new Float32Array(rate / 10));
      audio.flushPort();
      const { frames, samples } = mic.end();
      mic.close(); audio.restore();
      return { before, enough: samples >= 320, sound: nonZeroOf(frames) };
    };
    expect(await heldAfter(16_000, 480)).toEqual({ before: 320, enough: true, sound: 0 });
    expect(await heldAfter(48_000, 1_500)).toEqual({ before: 1_280, enough: true, sound: 0 });
  });

  it('keeps non-hold openMic callers (dictation, continuous mic) carrying samples without tagging', async () => {
    const audio = setupFakeAudio();
    const seen: Int16Array[] = [];
    const mic = await openMic(audio.ctx, (f) => seen.push(f), () => {});
    audio.process(makeWave(320, 0.5));
    audio.flushPort();
    expect(seen.length).toBe(1);
    expect(seen[0]!.some((v) => Math.abs(v) > 10_000)).toBe(true);
    mic.stop(); audio.restore();
  });

  it('writes 50 ms of zeros after a hold id arrives while keeping total length and later audio', { meta: { guards: ['R409.5'] } }, () => {
    const Tap = loadWorkletClass();
    const sent: WorkletMsg[] = [];
    const tap = new Tap();
    tap.port.postMessage = (m) => { sent.push(m); };
    tap.port.onmessage?.({ data: { type: 'hold', id: 1 } });
    tap.process([[makeWave(1_280, 0.8)]]); // 80 ms at 16 kHz = 4 x 20 ms frames
    const all = sent.flatMap((m) => Array.from(m.buf));
    expect(sent.map((m) => m.hold)).toEqual([1, 1, 1, 1]);
    expect(all.length).toBe(1_280);
    expect(all.slice(0, 800).filter((v) => v !== 0).length).toBe(0);
    expect(all.slice(800).filter((v) => v !== 0).length).toBe(480);
  });

  it('turns pre-press in-flight tone followed by silence into an all-zero hold with preserved length', () => {
    const Tap = loadWorkletClass();
    const sent: WorkletMsg[] = [];
    const tap = new Tap();
    tap.port.postMessage = (m) => { sent.push(m); };
    tap.port.onmessage?.({ data: { type: 'hold', id: 2 } });
    tap.process([[makeWave(224, 0.9)]]);
    tap.process([[new Float32Array(1_056)]]);
    const all = sent.flatMap((m) => Array.from(m.buf));
    expect(all.length).toBe(1_280);
    expect(all.filter((v) => v !== 0).length).toBe(0);
  });
});
