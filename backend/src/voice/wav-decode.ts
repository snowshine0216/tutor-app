// Shared 16 kHz mono 16-bit PCM WAV decoder for speech-to-text routes. Pure.
import { pcmFromWav, wavFromPcm } from './wav';

const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const SAMPLE_RATE = 16_000;
const BYTES_PER_SEC = SAMPLE_RATE * 2;

type WavBounds = { minSec: number; maxSec: number };

const dataChunkFits = (buf: Buffer): boolean => {
  for (let off = 12; off + 8 <= buf.length; ) {
    const size = buf.readUInt32LE(off + 4);
    if (buf.toString('ascii', off, off + 4) === 'data') return off + 8 + size <= buf.length;
    off += 8 + size + (size % 2);
  }
  return false;
};

export const decodeWav = (raw: string, opts: WavBounds): Buffer | null => {
  const minBytes = Math.round(opts.minSec * BYTES_PER_SEC);
  const maxBytes = Math.round(opts.maxSec * BYTES_PER_SEC);
  if (!raw || raw.length % 4 !== 0 || !BASE64_RE.test(raw)) return null;
  const buf = Buffer.from(raw, 'base64');
  if (buf.length < 44 || !dataChunkFits(buf)) return null;
  try {
    const info = pcmFromWav(buf);
    const validFmt = info.sampleRate === SAMPLE_RATE && info.channels === 1 && info.bitsPerSample === 16;
    const validLen = info.pcm.length >= minBytes && info.pcm.length <= maxBytes;
    return validFmt && validLen ? wavFromPcm(info.pcm, SAMPLE_RATE) : null;
  } catch {
    return null;
  }
};
