// Minimal PCM WAV read/write and 20 ms packetizing (pure).
export type WavInfo = { pcm: Buffer; sampleRate: number; channels: number; bitsPerSample: number };

export const wavFromPcm = (pcm: Buffer, sampleRate: number, channels = 1, bits = 16): Buffer => {
  const h = Buffer.alloc(44);
  const blockAlign = (channels * bits) / 8;
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(sampleRate * blockAlign, 28);
  h.writeUInt16LE(blockAlign, 32); h.writeUInt16LE(bits, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
};

export const wavStreamHeader = (sampleRate: number, channels = 1, bits = 16): Buffer => {
  const h = wavFromPcm(Buffer.alloc(0), sampleRate, channels, bits);
  h.writeUInt32LE(0xffffffff, 4);
  h.writeUInt32LE(0xffffffff, 40);
  return h;
};

const findChunk = (buf: Buffer, id: string): { start: number; size: number } | null => {
  for (let off = 12; off + 8 <= buf.length; ) {
    const size = buf.readUInt32LE(off + 4);
    if (buf.toString('ascii', off, off + 4) === id) return { start: off + 8, size };
    off += 8 + size + (size % 2);
  }
  return null;
};

const PCM_SUBTYPE = Buffer.from('0100000000001000800000aa00389b71', 'hex');

const integerPcm = (buf: Buffer, { start, size }: { start: number; size: number }): boolean => {
  if (size < 16 || start + size > buf.length) return false;
  const tag = buf.readUInt16LE(start);
  if (tag === 1) return true;
  if (tag !== 0xfffe || size < 40) return false;
  const extensionSize = buf.readUInt16LE(start + 16);
  return extensionSize >= 22 && extensionSize <= size - 18
    && buf.subarray(start + 24, start + 40).equals(PCM_SUBTYPE);
};

export const pcmFromWav = (buf: Buffer): WavInfo => {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE')
    throw new Error('Not a WAV file');
  const fmt = findChunk(buf, 'fmt ');
  const data = findChunk(buf, 'data');
  if (!fmt || !data) throw new Error('WAV file is missing fmt or data');
  if (!integerPcm(buf, fmt)) throw new Error('WAV is not integer PCM');
  return {
    pcm: buf.subarray(data.start, data.start + data.size),
    channels: buf.readUInt16LE(fmt.start + 2),
    sampleRate: buf.readUInt32LE(fmt.start + 4),
    bitsPerSample: buf.readUInt16LE(fmt.start + 14),
  };
};

export const chunkPcm = (pcm: Buffer, size: number): Buffer[] =>
  Array.from({ length: Math.ceil(pcm.length / size) }, (_, i) => {
    const part = pcm.subarray(i * size, (i + 1) * size);
    return part.length === size ? Buffer.from(part) : Buffer.concat([part, Buffer.alloc(size - part.length)]);
  });
