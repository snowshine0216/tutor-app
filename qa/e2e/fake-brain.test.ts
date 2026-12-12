import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { imageSize, scriptedBrain, type ScriptedReply } from './fake-brain';

const png = (w: number, h: number) => {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  return b.toString('base64');
};
// SOI, an APP0 segment to skip, then SOF0 with height before width.
const jpeg = (w: number, h: number) => Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03,
]).toString('base64');
const sha = (b64: string) => createHash('sha256').update(Buffer.from(b64, 'base64')).digest('hex');

describe('imageSize: pixel size from the file header (it survives the web app re-encoding the photo)', () => {
  it('reads PNG and JPEG, and gives undefined for anything else', () => {
    expect(imageSize(png(1000, 1400))).toEqual({ width: 1000, height: 1400 });
    expect(imageSize(jpeg(1000, 1300))).toEqual({ width: 1000, height: 1300 });
    expect(imageSize(Buffer.from('hello').toString('base64'))).toBeUndefined();
  });
});

describe('scriptedBrain: replies chosen by the photo, never by the network', () => {
  const replies: ScriptedReply[] = [
    { id: 'sheet-1', sha256: sha(png(1000, 1400)), size: { width: 1000, height: 1400 }, text: '{"title":"one"}' },
    { id: 'sheet-2', sha256: 'x', size: { width: 1000, height: 1300 }, text: '{"title":"two"}' },
    { id: 'practice', promptIncludes: '出题', text: '{"items":[]}' },
  ];
  const ask = (images: string[], prompt = '批改') =>
    scriptedBrain(replies).complete({ prompt, images: images.map((base64) => ({ mime: 'image/png', base64 })), effort: 'off' });

  it('matches the exact file by hash, a re-encoded photo by size, and a text request by prompt', async () => {
    expect((await ask([png(1000, 1400)])).text).toBe('{"title":"one"}');
    expect((await ask([jpeg(1000, 1300)])).text).toBe('{"title":"two"}');
    expect((await ask([], '请出题')).text).toBe('{"items":[]}');
  });
  it('fails loudly, naming the photo, when nothing matches', async () => {
    await expect(ask([png(640, 480)])).rejects.toThrow(/no scripted reply.*640×480/);
  });
  it('records each call and reports usage like a real provider', async () => {
    const b = scriptedBrain(replies);
    const r = await b.complete({ prompt: '请出题', effort: 'off' });
    expect(b.calls).toHaveLength(1);
    expect(r.usage.inputTokens).toBeGreaterThan(0);
    expect(b.model).toBe('fake-qwen');
  });
});
