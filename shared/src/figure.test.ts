// T107 C1 · figure.extract validation boundaries, one assertion per rule (the backend contract/property/fuzz tests drive it through the parsers).
import { describe, expect, it } from 'vitest';
import { isRegion, isVisual, MAX_FIGURES, MIN_REGION_SIDE, parseFigure, unionRegion } from './figure';

const ok = { x: 0.1, y: 0.1, w: 0.3, h: 0.3 };
const diagram = (regions: unknown, extra: object = {}) => parseFigure({ kind: 'diagram', regions, ...extra });
const UNCERTAIN = { kind: 'uncertain' };

describe('isRegion', () => {
  it('accepts the exact boundaries: origin, full page, minimum side, and the float-noise edge', () => {
    expect(isRegion({ x: 0, y: 0, w: 1, h: 1 })).toBe(true);
    expect(isRegion({ x: 0, y: 0, w: MIN_REGION_SIDE, h: MIN_REGION_SIDE })).toBe(true);
    expect(isRegion({ x: 0.7, y: 0.7, w: 0.3 + 1e-9, h: 0.3 + 1e-9 })).toBe(true);
  });
  it.each([
    ['x < 0', { ...ok, x: -0.001 }], ['y < 0', { ...ok, y: -0.001 }], ['w below minimum', { ...ok, w: MIN_REGION_SIDE - 1e-6 }],
    ['h below minimum', { ...ok, h: MIN_REGION_SIDE - 1e-6 }], ['x+w past 1', { ...ok, x: 0.8, w: 0.3 }], ['y+h past 1', { ...ok, y: 0.8, h: 0.3 }],
    ['x NaN', { ...ok, x: NaN }], ['y Infinity', { ...ok, y: Infinity }], ['w -Infinity', { ...ok, w: -Infinity }], ['h NaN', { ...ok, h: NaN }],
    ['x string', { ...ok, x: '0.1' }], ['y null', { ...ok, y: null }], ['w missing', { x: 0.1, y: 0.1, h: 0.3 }], ['h missing', { x: 0.1, y: 0.1, w: 0.3 }],
    ['x missing', { y: 0.1, w: 0.3, h: 0.3 }], ['y missing', { x: 0.1, w: 0.3, h: 0.3 }],
    ['null', null], ['a number', 3], ['a string', 'x'], ['an array', [0, 0, 1, 1]], ['undefined', undefined],
  ])('rejects %s', (_n, v) => expect(isRegion(v)).toBe(false));
});

describe('parseFigure', () => {
  it('absent stays absent (old recording); null too', () => {
    expect(parseFigure(undefined)).toBeUndefined();
    expect(parseFigure(null)).toBeUndefined();
  });
  it.each([['a string', 'diagram'], ['a number', 1], ['an array', [{ kind: 'text-only' }]], ['true', true], ['an unknown kind', { kind: 'x' }], ['no kind', {}]])(
    '%s is uncertain', (_n, v) => expect(parseFigure(v)).toEqual(UNCERTAIN));
  it('text-only and uncertain pass through without extra fields', () => {
    expect(parseFigure({ kind: 'text-only', regions: [ok], orientation: 90 })).toEqual({ kind: 'text-only' });
    expect(parseFigure({ kind: 'uncertain', regions: [ok] })).toEqual(UNCERTAIN);
  });
  it('a diagram needs 1..MAX_FIGURES regions, an array, all valid', () => {
    expect(diagram([ok])).toEqual({ kind: 'diagram', regions: [ok] });
    expect(diagram(Array.from({ length: MAX_FIGURES }, () => ok))).toMatchObject({ kind: 'diagram' });
    expect(diagram(Array.from({ length: MAX_FIGURES + 1 }, () => ok))).toEqual(UNCERTAIN);
    expect(diagram([])).toEqual(UNCERTAIN);
    expect(diagram(undefined)).toEqual(UNCERTAIN);
    expect(diagram('x')).toEqual(UNCERTAIN);
    expect(diagram({ 0: ok, length: 1 })).toEqual(UNCERTAIN);
    expect(diagram([ok, { ...ok, w: 0 }])).toEqual(UNCERTAIN);
  });
  it('orientation: only quarter turns, kept; absent or null means none; anything else is uncertain', () => {
    for (const o of [0, 90, 180, 270]) expect(diagram([ok], { orientation: o })).toEqual({ kind: 'diagram', regions: [ok], orientation: o });
    expect(diagram([ok], { orientation: null })).toEqual({ kind: 'diagram', regions: [ok] });
    for (const o of [45, -90, 360, '90', NaN, {}]) expect(diagram([ok], { orientation: o })).toEqual(UNCERTAIN);
  });
  it('a float-noise overshoot at the edge is clamped to the page', () => {
    const got = diagram([{ x: 0.7, y: 0.7, w: 0.3 + 5e-7, h: 0.3 + 5e-7 }]);
    expect(got).toMatchObject({ kind: 'diagram' });
    if (got?.kind === 'diagram') expect(got.regions[0].x + got.regions[0].w).toBeLessThanOrEqual(1 + 1e-12);
  });
});

it('isVisual: diagram and uncertain are known visual questions; text-only and absent are not', () => {
  expect(isVisual({ kind: 'diagram', regions: [ok] })).toBe(true);
  expect(isVisual({ kind: 'uncertain' })).toBe(true);
  expect(isVisual({ kind: 'text-only' })).toBe(false);
  expect(isVisual(undefined)).toBe(false);
});

it('unionRegion is the smallest box holding every region', () => {
  const one = unionRegion([ok]);
  expect([one.x, one.y, one.w, one.h].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0.1, 0.1, 0.3, 0.3]);
  const u = unionRegion([{ x: 0.1, y: 0.2, w: 0.2, h: 0.2 }, { x: 0.5, y: 0.1, w: 0.3, h: 0.2 }]);
  expect([u.x, u.y].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0.1, 0.1]);
  expect([u.w, u.h].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0.7, 0.3]);
});
