// Pure PCM helpers for the Talk page: mic float → 16 kHz int16 frames; server 24 kHz int16 → float for playback.
export const MIC_RATE = 16000;
export const PLAY_RATE = 24000;
export const FRAME_SAMPLES = 320; // 20 ms at 16 kHz

// Box-filter downsampling: each output sample averages the input samples it covers (enough for speech).
export const downsample = (input: Float32Array, inRate: number, outRate = MIC_RATE): Float32Array => {
  const ratio = inRate / outRate;
  const n = Math.floor(input.length / ratio);
  return Float32Array.from({ length: n }, (_, i) => {
    const from = Math.floor(i * ratio), to = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = from; j < to; j++) sum += input[j];
    return sum / Math.max(1, to - from);
  });
};

export const toInt16 = (f: Float32Array): Int16Array =>
  Int16Array.from(f, (x) => { const c = Math.max(-1, Math.min(1, x)); return c < 0 ? Math.round(c * 32768) : Math.round(c * 32767); });

export const int16ToFloat = (s: Int16Array): Float32Array => Float32Array.from(s, (x) => x / 32768);

export const frames16k = (carry: Int16Array, chunk: Int16Array): { frames: Int16Array[]; carry: Int16Array } => {
  const all = new Int16Array(carry.length + chunk.length);
  all.set(carry); all.set(chunk, carry.length);
  const whole = Math.floor(all.length / FRAME_SAMPLES);
  return {
    frames: Array.from({ length: whole }, (_, i) => all.slice(i * FRAME_SAMPLES, (i + 1) * FRAME_SAMPLES)),
    carry: all.slice(whole * FRAME_SAMPLES),
  };
};

export const level = (f: Float32Array): number => {
  if (!f.length) return 0;
  let sum = 0;
  for (const x of f) sum += x * x;
  return Math.sqrt(sum / f.length);
};

// Single-stage output normalization with peak limiting for talking-mode PCM: lifts quiet speech without amplifying silence or clipping.
const TARGET_RMS = 0.24;
const MAX_GAIN = 2.5;
const PEAK_CEILING = 0.915;
const SILENCE_RMS = 0.002;

export const normalizeSpeech = (f: Float32Array): Float32Array => {
  if (!f.length) return f;
  const rms = level(f);
  if (rms < SILENCE_RMS) return new Float32Array(f.length);
  let peak = 0;
  for (let i = 0; i < f.length; i++) {
    const a = Math.abs(f[i]);
    if (a > peak) peak = a;
  }
  const desiredGain = rms < TARGET_RMS ? Math.min(MAX_GAIN, TARGET_RMS / rms) : 1;
  const gain = peak > 0 ? Math.min(desiredGain, PEAK_CEILING / peak) : 1;
  if (Math.abs(gain - 1) < 1e-4) return f;
  const out = new Float32Array(f.length);
  for (let i = 0; i < f.length; i++) {
    const v = f[i] * gain;
    out[i] = v > PEAK_CEILING ? PEAK_CEILING : v < -PEAK_CEILING ? -PEAK_CEILING : v;
  }
  return out;
};
