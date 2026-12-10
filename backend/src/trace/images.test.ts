import { describe, it, expect } from 'vitest';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { imageName, keepImage, readImage, validName, clearImages } from './images';

const img = { mime: 'image/jpeg', base64: Buffer.from('photo-bytes').toString('base64') };

describe('trace photos', () => {
  it('names a photo by its content hash, so the same photo is stored once', () => {
    expect(imageName(img)).toMatch(/^[a-f0-9]{64}\.jpg$/);
    expect(imageName({ ...img, mime: 'image/png' })).toMatch(/\.png$/);
    expect(imageName(img)).toBe(imageName({ ...img }));
  });
  it('only accepts its own file names (no path tricks)', () => {
    expect(validName(imageName(img))).toBe(true);
    expect(validName('../../.env')).toBe(false);
    expect(validName('abc.jpg')).toBe(false);
  });
  it('keeps, reads back and clears photos under <dataDir>/trace', () => {
    const dir = mkdtempSync(join(tmpdir(), 'trace-'));
    const keep = keepImage(dir);
    const name = keep(img);
    keep(img);
    expect(readdirSync(join(dir, 'trace'))).toEqual([name]);
    expect(readImage(dir, name)).toEqual({ mime: 'image/jpeg', base64: img.base64 });
    expect(readImage(dir, '../x')).toBeNull();
    expect(clearImages(dir)).toBe(1);
    expect(readImage(dir, name)).toBeNull();
  });
});
