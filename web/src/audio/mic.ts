// Mic edge: getUserMedia → AudioWorklet (buffers exactly 20 ms at the device rate) → 16 kHz int16 frames.
// The worklet is loaded from a Blob URL so it needs no separate build entry.
import { downsample, frames16k, level, toInt16 } from './pcm';

const WORKLET = `
class MicTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(Math.round(sampleRate * 0.02));
    this.n = 0;
    this.hold = 0;
    this.mute = 0;
    this.port.onmessage = (e) => {
      if (e.data && e.data.type === 'hold') {
        this.hold = e.data.id; this.n = 0; this.mute = Math.round(sampleRate * 0.05);
      }
    };
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = this.mute > 0 ? (this.mute--, 0) : ch[i];
      if (this.n === this.buf.length) {
        this.port.postMessage({ buf: this.buf.slice(0), hold: this.hold });
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('mic-tap', MicTap);`;

export type Mic = { stop: () => void; setHold?: (id: number) => void };

const unpackWorkletMsg = (data: unknown): { buf: Float32Array; hold?: number } | null => {
  if (data instanceof Float32Array) return { buf: data };
  if (data && typeof data === 'object' && 'buf' in data && (data as { buf: unknown }).buf instanceof Float32Array) {
    const m = data as { buf: Float32Array; hold?: number };
    return { buf: m.buf, hold: m.hold };
  }
  return null;
};

const stopStream = (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop());
const abortError = () => new Error('Mic setup aborted');

const raceAbort = <T,>(promise: Promise<T>, signal: AbortSignal | undefined, onAbort: () => void): Promise<T> => {
  if (!signal) return promise;
  if (signal.aborted) { onAbort(); return Promise.reject(abortError()); }
  return new Promise<T>((resolve, reject) => {
    const handle = () => { onAbort(); reject(abortError()); };
    signal.addEventListener('abort', handle, { once: true });
    promise.then(
      (value) => { signal.removeEventListener('abort', handle); resolve(value); },
      (err: unknown) => { signal.removeEventListener('abort', handle); reject(err); },
    );
  });
};

const attachPort = (
  ctx: AudioContext, tap: AudioWorkletNode,
  onFrame: (f: Int16Array, hold?: number) => void, onLevel: (l: number) => void,
) => {
  let carry: Int16Array = new Int16Array(0);
  let expectedHold: number | null = null;
  tap.port.onmessage = (e: MessageEvent<unknown>) => {
    const msg = unpackWorkletMsg(e.data);
    if (!msg || (expectedHold !== null && msg.hold !== expectedHold)) return;
    onLevel(level(msg.buf));
    const r = frames16k(carry, toInt16(downsample(msg.buf, ctx.sampleRate)));
    carry = r.carry;
    r.frames.forEach((f) => onFrame(f, msg.hold));
  };
  return (id: number) => { expectedHold = id; carry = new Int16Array(0); tap.port.postMessage({ type: 'hold', id }); };
};

const wireMic = (
  ctx: AudioContext, stream: MediaStream, src: MediaStreamAudioSourceNode, tap: AudioWorkletNode,
  onFrame: (f: Int16Array, hold?: number) => void, onLevel: (l: number) => void,
): Mic => {
  const setHold = attachPort(ctx, tap, onFrame, onLevel);
  src.connect(tap);
  tap.connect(ctx.destination); // the tap outputs silence; connecting keeps it processing in every browser
  return {
    setHold,
    stop: () => { tap.port.onmessage = null; src.disconnect(); tap.disconnect(); stopStream(stream); },
  };
};

export const openMic = async (
  ctx: AudioContext,
  onFrame: (f: Int16Array, hold?: number) => void,
  onLevel: (l: number) => void,
  signal?: AbortSignal,
): Promise<Mic> => {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  let stopped = false;
  const release = () => { if (!stopped) { stopped = true; stopStream(stream); } };
  if (signal?.aborted) { release(); throw abortError(); }
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
  const build = async () => {
    try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    return { src: ctx.createMediaStreamSource(stream), tap: new AudioWorkletNode(ctx, 'mic-tap') };
  };
  const nodes = await raceAbort(build(), signal, release).catch((e: unknown) => {
    release(); // never leave the mic light on when setup fails or aborts
    throw e;
  });
  if (signal?.aborted) { nodes.src.disconnect(); nodes.tap.disconnect(); release(); throw abortError(); }
  return wireMic(ctx, stream, nodes.src, nodes.tap, onFrame, onLevel);
};

// Safari AudioSession routing: set play-and-record while mic is active, restore playback when chat stops.
export const setAudioSession = (type: 'play-and-record' | 'playback') => {
  try {
    const session = (navigator as unknown as { audioSession?: { type?: string } }).audioSession;
    if (session && typeof session === 'object') session.type = type;
  } catch { /* unsupported browser */ }
};
