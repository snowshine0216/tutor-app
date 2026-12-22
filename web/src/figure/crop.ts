// Pure geometry for figure crops. The canvas edge (photo.ts cropPhoto) only executes what is computed here.
import { isRegion, MIN_REGION_SIDE, type FigureRegion, type Orientation } from '@tutor/shared';

type Size = { width: number; height: number };
export type PixelRect = { x: number; y: number; w: number; h: number };
export const CROP_PAD = 0.015; // of the image side: keeps a label or a pictured choice that touches the box
const NUDGE_STEP = 0.02;

const snap = (v: number) => Math.round(v * 1e6) / 1e6; // 0.715 * 1000 must not become 715.0000001
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const cropRect = (region: FigureRegion, size: Size, pad = CROP_PAD): PixelRect => {
  const { width, height } = size;
  if (!isRegion(region) || !(width >= 1) || !(height >= 1) || !Number.isFinite(width + height)) throw new RangeError('invalid figure region or image size');
  const x0 = clamp(Math.floor(snap((region.x - pad) * width)), 0, width - 1);
  const y0 = clamp(Math.floor(snap((region.y - pad) * height)), 0, height - 1);
  const x1 = clamp(Math.ceil(snap((region.x + region.w + pad) * width)), x0 + 1, width);
  const y1 = clamp(Math.ceil(snap((region.y + region.h + pad) * height)), y0 + 1, height);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

// Orientation is the clockwise turn that makes the figure's text upright; a quarter turn swaps the output sides.
export const cropOutput = (rect: PixelRect, orientation?: Orientation): Size & { turns: number } => {
  const turns = (orientation ?? 0) / 90;
  return turns % 2 ? { width: rect.h, height: rect.w, turns } : { width: rect.w, height: rect.h, turns };
};

export const fitSide = (width: number, height: number, max: number): Size => {
  const k = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
};

export type Nudge = 'left' | 'right' | 'up' | 'down' | 'grow' | 'shrink';
export const nudgeRegion = (r: FigureRegion, op: Nudge, step = NUDGE_STEP): FigureRegion => {
  const move = (v: number, d: number, size: number) => clamp(snap(v + d), 0, 1 - size);
  const resize = (v: number, size: number, d: number) => {
    const next = clamp(snap(size + d), MIN_REGION_SIDE, 1);
    return { v: clamp(snap(v - (next - size) / 2), 0, 1 - next), size: next };
  };
  switch (op) {
    case 'left': return { ...r, x: move(r.x, -step, r.w) };
    case 'right': return { ...r, x: move(r.x, step, r.w) };
    case 'up': return { ...r, y: move(r.y, -step, r.h) };
    case 'down': return { ...r, y: move(r.y, step, r.h) };
    default: {
      const d = op === 'grow' ? step : -step;
      const [a, b] = [resize(r.x, r.w, d), resize(r.y, r.h, d)];
      return { x: a.v, y: b.v, w: a.size, h: b.size };
    }
  }
};
