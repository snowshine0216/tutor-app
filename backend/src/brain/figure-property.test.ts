// T106 C1 · PROPERTY evidence: bounded generated region values against an independent oracle (not fuzz: inputs are well-typed numbers).
import { describe, expect, it } from 'vitest';
import { MAX_FIGURES, MIN_REGION_SIDE, parseFigure, unionRegion, type FigureRegion } from '@tutor/shared';

const EDGE = [0, 1, 0.5, MIN_REGION_SIDE, MIN_REGION_SIDE / 2, 1 - 1e-9, 1 + 1e-9, 1 + 1e-3, -0, -1e-9, -1, 2, 1e308, Number.MAX_VALUE, Number.NaN, Infinity, -Infinity];
const lcg = (seed: number) => { let c = seed >>> 0; return () => ((c = (Math.imul(c, 1664525) + 1013904223) >>> 0) / 2 ** 32); };
const pick = (r: () => number) => (r() < 0.5 ? EDGE[Math.floor(r() * EDGE.length)] : r() * 1.2 - 0.1);
const regions = (seed: number, count: number) => { const r = lcg(seed); return Array.from({ length: count }, () => ({ x: pick(r), y: pick(r), w: pick(r), h: pick(r) })); };

// The oracle restates the contract independently of the implementation.
const oracleOk = ({ x, y, w, h }: FigureRegion) =>
  [x, y, w, h].every(Number.isFinite) && x >= 0 && y >= 0 && w >= MIN_REGION_SIDE && h >= MIN_REGION_SIDE && x + w <= 1 + 1e-6 && y + h <= 1 + 1e-6;

describe('T106 C1 figure region property (bounded, seeded)', () => {
  it.each([1, 17, 20261221, 0xffffffff])('seed %i: a diagram survives iff every region is valid, and survivors stay inside [0,1]', (seed) => {
    for (const set of Array.from({ length: 150 }, (_, i) => regions(seed + i, 1 + (i % (MAX_FIGURES + 1))))) {
      const got = parseFigure({ kind: 'diagram', regions: set });
      const why = JSON.stringify(set);
      if (!set.every(oracleOk)) { expect(got, why).toEqual({ kind: 'uncertain' }); continue; }
      expect(got?.kind, why).toBe('diagram');
      if (got?.kind !== 'diagram') continue;
      expect(got.regions).toHaveLength(set.length);
      for (const g of got.regions) {
        expect([g.x, g.y, g.w, g.h].every(Number.isFinite), why).toBe(true);
        expect(g.x >= 0 && g.y >= 0 && g.x + g.w <= 1 && g.y + g.h <= 1 && g.w > 0 && g.h > 0, why).toBe(true);
      }
    }
  });

  it('one invalid region among valid ones makes the whole item uncertain, at any position', () => {
    const ok = { x: 0.1, y: 0.1, w: 0.3, h: 0.3 };
    for (const bad of [{ ...ok, w: 0 }, { ...ok, x: Number.NaN }, { ...ok, h: Infinity }, { ...ok, y: 0.9 }]) {
      for (let at = 0; at < MAX_FIGURES; at += 1) {
        const set = Array.from({ length: MAX_FIGURES }, (_, i) => (i === at ? bad : ok));
        expect(parseFigure({ kind: 'diagram', regions: set })).toEqual({ kind: 'uncertain' });
      }
    }
  });

  it('the union of valid regions is valid and contains each of them', () => {
    for (const seed of [3, 9, 27]) {
      const valid = regions(seed, 400).filter(oracleOk).slice(0, 40);
      for (let i = 0; i + 3 <= valid.length; i += 3) {
        const set = valid.slice(i, i + 3);
        const u = unionRegion(set);
        expect(oracleOk(u)).toBe(true);
        for (const r of set) expect(u.x <= r.x && u.y <= r.y && u.x + u.w >= r.x + r.w - 1e-12 && u.y + u.h >= r.y + r.h - 1e-12).toBe(true);
      }
    }
  });
});
