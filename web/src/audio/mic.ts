// Mic edge: getUserMedia → AudioWorklet (buffers exactly 20 ms at the device rate) → 16 kHz int16 frames.
// The worklet is loaded from a Blob URL so it needs no separate build entry.
import { downsample, frames16k, level, toInt16 } from './pcm';

const WORKLET = `
class MicTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(Math.round(sampleRate * 0.02)); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('mic-tap', MicTap);`;

export type Mic = { stop: () => void };

export const openMic = async (ctx: AudioContext, onFrame: (f: Int16Array) => void, onLevel: (l: number) => void): Promise<Mic> => {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
  const build = async () => {
    try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    return { src: ctx.createMediaStreamSource(stream), tap: new AudioWorkletNode(ctx, 'mic-tap') };
  };
  const { src, tap } = await build().catch((e: unknown) => {
    stream.getTracks().forEach((t) => t.stop()); // never leave the mic light on when setup fails
    throw e;
  });
  let carry: Int16Array = new Int16Array(0); // I/O edge: leftover samples between worklet posts
  tap.port.onmessage = (e: MessageEvent<Float32Array>) => {
    onLevel(level(e.data));
    const r = frames16k(carry, toInt16(downsample(e.data, ctx.sampleRate)));
    carry = r.carry;
    r.frames.forEach(onFrame);
  };
  src.connect(tap);
  tap.connect(ctx.destination); // the tap outputs silence; connecting keeps it processing in every browser
  return {
    stop: () => {
      tap.port.onmessage = null;
      src.disconnect(); tap.disconnect();
      stream.getTracks().forEach((t) => t.stop());
    },
  };
};
