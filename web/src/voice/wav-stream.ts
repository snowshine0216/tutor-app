// Incremental WAV parser for chunked streaming responses (pure): handles header splits and split 16-bit samples.
export class WavFormatError extends Error {
  constructor(message = 'Not a valid WAV stream') { super(message); this.name = 'WavFormatError'; }
}

const concat = (a: Uint8Array, b: Uint8Array): Uint8Array => {
  if (!a.byteLength) return b;
  if (!b.byteLength) return a;
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(a, 0);
  out.set(b, a.byteLength);
  return out;
};

const ascii = (b: Uint8Array, start: number, len: number): string =>
  String.fromCharCode(...b.subarray(start, start + len));

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

const emitEven = (carry: Uint8Array, incoming: Uint8Array): { pcm: ArrayBuffer[]; carry: Uint8Array; bytes: number } => {
  const all = concat(carry, incoming);
  const even = Math.floor(all.byteLength / 2) * 2;
  if (even === 0) return { pcm: [], carry: all, bytes: 0 };
  const slice = all.slice(0, even);
  return { pcm: [slice.buffer], carry: all.slice(even), bytes: even };
};

type HeaderState = { phase: 'riff' | 'chunk' | 'skip' | 'data'; buf: Uint8Array; skip: number; sawFmt: boolean; sampleRate: number; total: number };

const parseRiff = (s: HeaderState): 'more' | 'wait' | 'data' => {
  if (s.buf.byteLength < 12) return 'wait';
  if (ascii(s.buf, 0, 4) !== 'RIFF' || ascii(s.buf, 8, 4) !== 'WAVE') throw new WavFormatError();
  s.buf = s.buf.slice(12);
  s.phase = 'chunk';
  return 'more';
};

const parseFmt = (s: HeaderState, size: number, padded: number): 'more' | 'wait' => {
  if (size < 16) throw new WavFormatError('WAV fmt chunk too short');
  if (s.buf.byteLength < 8 + padded) return 'wait';
  s.sampleRate = viewOf(s.buf).getUint32(12, true);
  s.sawFmt = true;
  s.buf = s.buf.slice(8 + padded);
  return 'more';
};

const parseChunk = (s: HeaderState): 'more' | 'wait' | 'data' => {
  if (s.buf.byteLength < 8) return 'wait';
  const id = ascii(s.buf, 0, 4);
  const size = viewOf(s.buf).getUint32(4, true);
  if (id === 'data') {
    if (!s.sawFmt) throw new WavFormatError('WAV missing fmt chunk');
    s.buf = s.buf.slice(8); s.phase = 'data';
    return 'data';
  }
  const padded = size + (size % 2);
  if (id === 'fmt ') return parseFmt(s, size, padded);
  s.buf = s.buf.slice(8); s.skip = padded; s.phase = 'skip';
  return 'more';
};

const skipBytes = (s: HeaderState): 'more' | 'wait' => {
  if (s.buf.byteLength < s.skip) { s.skip -= s.buf.byteLength; s.buf = new Uint8Array(0); return 'wait'; }
  s.buf = s.buf.slice(s.skip);
  s.skip = 0;
  s.phase = 'chunk';
  return 'more';
};

const advanceHeader = (s: HeaderState): boolean => {
  for (;;) {
    if (s.phase === 'data') return true;
    const step = s.phase === 'riff' ? parseRiff(s) : s.phase === 'chunk' ? parseChunk(s) : skipBytes(s);
    if (step !== 'more') return step === 'data';
  }
};

export const makeWavStreamParser = () => {
  const s: HeaderState = { phase: 'riff', buf: new Uint8Array(0), skip: 0, sawFmt: false, sampleRate: 24000, total: 0 };
  const feed = (chunk: Uint8Array): ArrayBuffer[] => {
    if (s.phase !== 'data') {
      s.buf = concat(s.buf, chunk);
      if (!advanceHeader(s)) return [];
      chunk = s.buf;
      s.buf = new Uint8Array(0);
    }
    const out = emitEven(s.buf, chunk);
    s.buf = out.carry;
    s.total += out.bytes;
    return out.pcm;
  };
  return { feed, sampleRate: () => s.sampleRate, finish: () => s.phase === 'data' && s.total >= 2 };
};

export const wavBlobFromPcm = (chunks: readonly ArrayBuffer[], sampleRate: number, channels = 1, bits = 16): Blob => {
  const size = chunks.reduce((n, c) => n + c.byteLength, 0);
  const h = new ArrayBuffer(44);
  const v = new DataView(h);
  const put = (at: number, text: string) => [...text].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  const align = (channels * bits) / 8;
  put(0, 'RIFF'); v.setUint32(4, 36 + size, true); put(8, 'WAVE');
  put(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * align, true);
  v.setUint16(32, align, true); v.setUint16(34, bits, true);
  put(36, 'data'); v.setUint32(40, size, true);
  return new Blob([h, ...chunks], { type: 'audio/wav' });
};
