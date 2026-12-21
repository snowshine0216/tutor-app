import { describe, expect, it } from 'vitest';
import { expectedBox, inCrop, landmarks, png, SHEET_A, SHEET_B, SHEET_C, SHEET_D, SHEET_E, SHEET_R } from './figure-sheets';

describe('figure-history synthetic sheets', () => {
  it('every sheet is a valid PNG of its stored size, and the sizes are all different (the fake brain matches by size)', () => {
    const sheets = [SHEET_A, SHEET_B, SHEET_R, SHEET_D, SHEET_C, SHEET_E];
    sheets.forEach((s) => {
      const b = png(s);
      expect(b.subarray(1, 4).toString('ascii')).toBe('PNG');
      expect([b.readUInt32BE(16), b.readUInt32BE(20)]).toEqual([s.w, s.h]);
    });
    expect(new Set(sheets.map((s) => `${s.w}x${s.h}`)).size).toBe(sheets.length);
  });
  it('the rotated sheet stores the upright figure turned a quarter anticlockwise; a clockwise turn of the crop restores it', () => {
    expect([SHEET_R.w, SHEET_R.h]).toEqual([560, 800]);
    const [first] = landmarks(SHEET_R); // upright centre (125, 215) on an 800 x 560 page
    expect([first.x, first.y]).toEqual([215, 675]);
    const box = expectedBox(SHEET_R.region, SHEET_R.w, SHEET_R.h);
    const at = inCrop(first, box, true);
    expect([at.w, at.h]).toEqual([box.h, box.w]);
    expect(at.x).toBeGreaterThan(0);
    expect(at.x).toBeLessThan(at.w);
  });
  it('the expected box adds 1.5 % of each side and never leaves the image', () => {
    expect(expectedBox({ x: 0, y: 0, w: 1, h: 1 }, 300, 200)).toEqual({ x: 0, y: 0, w: 300, h: 200 });
    expect(expectedBox({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, 1000, 1000)).toEqual({ x: 85, y: 185, w: 330, h: 430 });
  });
  it('same-stem sheets A and B differ only in their solids: different colours, counts and places', () => {
    expect(SHEET_A.cubes).toHaveLength(2);
    expect(SHEET_B.cubes).toHaveLength(4);
    const colours = (c: typeof SHEET_A.cubes) => c.map((x) => x.color.join(','));
    expect(colours(SHEET_A.cubes).filter((c) => colours(SHEET_B.cubes).includes(c))).toEqual([]);
  });
});
