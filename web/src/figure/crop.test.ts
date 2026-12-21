// T106 C1 · crop mapping: normalized region + image size -> integer pixel rect, clamped and padded (pure).
import { describe, expect, it } from 'vitest';
import { cropOutput, cropRect, CROP_PAD, fitSide, nudgeRegion } from './crop';

const size = { width: 1000, height: 800 };

describe('T106 C1 cropRect', () => {
  it('maps a region to integer pixels with a small pad that keeps labels and pictured choices', () => {
    const r = cropRect({ x: 0.2, y: 0.25, w: 0.5, h: 0.5 }, size);
    expect(r).toEqual({ x: 185, y: 188, w: 530, h: 424 });
    expect(Object.values(r).every(Number.isInteger)).toBe(true);
    expect(CROP_PAD).toBeGreaterThan(0);
  });

  it('clamps to the image at every edge and never returns an empty or outside rect', () => {
    expect(cropRect({ x: 0, y: 0, w: 1, h: 1 }, size)).toEqual({ x: 0, y: 0, w: 1000, h: 800 });
    const corner = cropRect({ x: 0.98, y: 0.98, w: 0.02, h: 0.02 }, size);
    expect(corner.x + corner.w).toBeLessThanOrEqual(1000);
    expect(corner.y + corner.h).toBeLessThanOrEqual(800);
    expect(corner.w).toBeGreaterThanOrEqual(1);
    const tiny = cropRect({ x: 0.5, y: 0.5, w: 0.02, h: 0.02 }, { width: 10, height: 10 }, 0);
    expect(tiny.w).toBeGreaterThanOrEqual(1);
  });

  it('is exact on the uploaded pixels: no padding means the region maps exactly', () => {
    expect(cropRect({ x: 0.1, y: 0.5, w: 0.4, h: 0.25 }, size, 0)).toEqual({ x: 100, y: 400, w: 400, h: 200 });
  });

  it('rejects an invalid region or size instead of guessing', () => {
    expect(() => cropRect({ x: Number.NaN, y: 0, w: 0.5, h: 0.5 }, size)).toThrow(RangeError);
    expect(() => cropRect({ x: 0.8, y: 0, w: 0.5, h: 0.5 }, size)).toThrow(RangeError);
    expect(() => cropRect({ x: 0, y: 0, w: 0.5, h: 0.5 }, { width: 0, height: 5 })).toThrow(RangeError);
  });

  it('is deterministic', () => {
    const region = { x: 0.31, y: 0.07, w: 0.44, h: 0.19 };
    expect(cropRect(region, size)).toEqual(cropRect(region, size));
  });
});

describe('T106 C1 orientation and output size', () => {
  const rect = { x: 0, y: 0, w: 300, h: 100 };
  it('a quarter turn swaps the output sides; a half turn keeps them', () => {
    expect(cropOutput(rect, 0)).toEqual({ width: 300, height: 100, turns: 0 });
    expect(cropOutput(rect, 90)).toEqual({ width: 100, height: 300, turns: 1 });
    expect(cropOutput(rect, 180)).toEqual({ width: 300, height: 100, turns: 2 });
    expect(cropOutput(rect, 270)).toEqual({ width: 100, height: 300, turns: 3 });
    expect(cropOutput(rect, undefined)).toEqual({ width: 300, height: 100, turns: 0 });
  });
  it('fitSide scales the long side down to the limit and never up', () => {
    expect(fitSide(3000, 1500, 1500)).toEqual({ width: 1500, height: 750 });
    expect(fitSide(300, 100, 1500)).toEqual({ width: 300, height: 100 });
  });
});

describe('T106 C1 nudgeRegion (调整配图)', () => {
  const r = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };
  it('moves, grows and shrinks by one step and stays inside 0..1', () => {
    expect(nudgeRegion(r, 'right')).toMatchObject({ x: 0.22 });
    expect(nudgeRegion(r, 'up')).toMatchObject({ y: 0.18 });
    expect(nudgeRegion(r, 'grow').w).toBeCloseTo(0.42);
    expect(nudgeRegion(r, 'shrink').w).toBeCloseTo(0.38);
  });
  it('clamps at the edges and keeps the minimum size', () => {
    expect(nudgeRegion({ x: 0, y: 0, w: 1, h: 1 }, 'grow')).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    expect(nudgeRegion({ x: 0.6, y: 0.6, w: 0.4, h: 0.4 }, 'right').x).toBeCloseTo(0.6);
    expect(nudgeRegion({ x: 0, y: 0, w: 0.4, h: 0.4 }, 'left').x).toBe(0);
    let s = r; for (let i = 0; i < 40; i += 1) s = nudgeRegion(s, 'shrink');
    expect(s.w).toBeGreaterThanOrEqual(0.02);
  });
});
