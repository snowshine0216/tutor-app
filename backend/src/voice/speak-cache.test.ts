import { describe, it, expect } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { speakCache, speakKey } from './speak-cache';

describe('read-aloud cache', () => {
  it('the key depends on text, voice and speed', () => {
    const k = speakKey({ text: '你好', voice: 'v', speed: 0 });
    expect(k).toMatch(/^[a-f0-9]{64}$/);
    expect(speakKey({ text: '你好', voice: 'v', speed: 0 })).toBe(k);
    expect(speakKey({ text: '你好', voice: 'w', speed: 0 })).not.toBe(k);
    expect(speakKey({ text: '你好', voice: 'v', speed: 10 })).not.toBe(k);
  });
  it('stores and returns the WAV under <dataDir>/speak, and clears', () => {
    const c = speakCache(mkdtempSync(join(tmpdir(), 'speak-')));
    const input = { text: '你好', voice: 'v', speed: 0 };
    expect(c.get(input)).toBeNull();
    c.put(input, Buffer.from('RIFFwav'));
    expect(c.get(input)?.toString()).toBe('RIFFwav');
    expect(c.stats()).toEqual({ entries: 1 });
    expect(c.clear()).toBe(1);
    expect(c.get(input)).toBeNull();
  });
});
