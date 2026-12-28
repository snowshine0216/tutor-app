// Pure 16 kHz mono 16-bit PCM WAV encoder for dictation recordings.
const SAMPLE_RATE = 16_000;
export const MIN_SAMPLES = Math.round(0.3 * SAMPLE_RATE); // 4800 samples = 0.3 s
export const MAX_SAMPLES = 120 * SAMPLE_RATE; // 1,920,000 samples = 120 s

export const concatInt16 = (frames: readonly Int16Array[], maxSamples: number): Int16Array => {
  const total = Math.min(maxSamples, frames.reduce((sum, f) => sum + f.length, 0));
  const out = new Int16Array(total);
  let offset = 0;
  for (const frame of frames) {
    if (offset >= total) break;
    const count = Math.min(frame.length, total - offset);
    out.set(count === frame.length ? frame : frame.subarray(0, count), offset);
    offset += count;
  }
  return out;
};

const writeAscii = (view: DataView, offset: number, text: string) => {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
};

const writeHeader = (view: DataView, dataBytes: number) => {
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);
};

export const encodeWav16k = (pcm: Int16Array): Uint8Array => {
  const dataBytes = pcm.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  writeHeader(new DataView(buf), dataBytes);
  new Int16Array(buf, 44, pcm.length).set(pcm);
  return new Uint8Array(buf);
};

export const bytesToBase64 = (bytes: Uint8Array): string => {
  const chunk = 0x8000;
  const count = Math.ceil(bytes.length / chunk);
  const binary = Array.from({ length: count }, (_, i) =>
    String.fromCharCode(...bytes.subarray(i * chunk, (i + 1) * chunk)),
  ).join('');
  return btoa(binary);
};
