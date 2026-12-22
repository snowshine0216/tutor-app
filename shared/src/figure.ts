// figure.extract: what the photo call says about the picture of one item (pure; shared by the parsers and the web crop).
// Regions are normalized (0..1) in the frame of the *uploaded* image. Anything that cannot be trusted degrades to
// `uncertain`, so a bad payload never crashes a parse and never produces a guessed crop.
export type FigureRegion = { x: number; y: number; w: number; h: number };
export type Orientation = 0 | 90 | 180 | 270; // clockwise turn that makes the figure's text upright
export type FigureInfo =
  | { kind: 'text-only' }
  | { kind: 'diagram'; regions: FigureRegion[]; orientation?: Orientation }
  | { kind: 'uncertain' };

export const MAX_FIGURES = 4;
export const MIN_REGION_SIDE = 0.02;
const EDGE_TOLERANCE = 1e-6; // float noise at the right and bottom edges, never a clipped figure
const ORIENTATIONS: readonly number[] = [0, 90, 180, 270];
const UNCERTAIN: FigureInfo = { kind: 'uncertain' };

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const isRegion = (v: unknown): v is FigureRegion => {
  if (typeof v !== 'object' || v === null) return false;
  const { x, y, w, h } = v as Record<string, unknown>;
  if (!num(x) || !num(y) || !num(w) || !num(h)) return false;
  return x >= 0 && y >= 0 && w >= MIN_REGION_SIDE && h >= MIN_REGION_SIDE
    && x + w <= 1 + EDGE_TOLERANCE && y + h <= 1 + EDGE_TOLERANCE;
};

const clampEdge = ({ x, y, w, h }: FigureRegion): FigureRegion =>
  ({ x, y, w: Math.min(w, 1 - x), h: Math.min(h, 1 - y) });

const diagram = (v: Record<string, unknown>): FigureInfo => {
  const { regions, orientation } = v;
  if (!Array.isArray(regions) || regions.length < 1 || regions.length > MAX_FIGURES || !regions.every(isRegion)) return UNCERTAIN;
  if (orientation === undefined || orientation === null) return { kind: 'diagram', regions: regions.map(clampEdge) };
  if (typeof orientation !== 'number' || !ORIENTATIONS.includes(orientation)) return UNCERTAIN;
  return { kind: 'diagram', regions: regions.map(clampEdge), orientation: orientation as Orientation };
};

// undefined = the field was absent (an old recording): the item keeps no figure information at all.
export const parseFigure = (v: unknown): FigureInfo | undefined => {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'object' || Array.isArray(v)) return UNCERTAIN;
  const o = v as Record<string, unknown>;
  if (o.kind === 'text-only') return { kind: 'text-only' };
  return o.kind === 'diagram' ? diagram(o) : UNCERTAIN;
};

// A known visual question: a diagram, or a figure the model could not place. Text-only and absent are not.
export const isVisual = (f: FigureInfo | undefined): boolean => f?.kind === 'diagram' || f?.kind === 'uncertain';

// Several figures of one item become one crop: the smallest box holding them all.
export const unionRegion = (regions: readonly FigureRegion[]): FigureRegion => {
  const x = Math.min(...regions.map((r) => r.x));
  const y = Math.min(...regions.map((r) => r.y));
  return { x, y, w: Math.max(...regions.map((r) => r.x + r.w)) - x, h: Math.max(...regions.map((r) => r.y + r.h)) - y };
};
