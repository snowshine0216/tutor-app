// Synthetic 观察物体 sheets for the figure-history journey (T107 C-iii). Pure and deterministic; no fonts, no files, no
// real worksheet: a sheet is a white page with solid-colour squares standing in for solids. The question text comes from the
// scripted brain reply, so the pixels only need distinctive landmarks. Expected positions are computed here from the layout
// below, never from the app's crop code, so the journey compares decoded pixels with an independent source.
import { deflateSync } from 'node:zlib';

export type Rgb = readonly [number, number, number];
export type Cube = { x: number; y: number; s: number; color: Rgb };
export type Region = { x: number; y: number; w: number; h: number };
export type FigureSheet = {
  id: string; w: number; h: number; // the stored image (after any turn) in pixels
  region: Region; // normalized, in the stored image: what the scripted photo call reports
  cubes: Cube[]; // landmarks inside the figure, in upright page coordinates
  aliens: Cube[]; // squares of another sheet's colour OUTSIDE the figure: a crop that strays shows them
  turn?: 'ccw'; // the page was photographed a quarter turn anticlockwise: upright content is stored rotated
  upright: { w: number; h: number };
};

export const STEM = '数一数，有几个正方体？';
const RED: Rgb = [214, 40, 40];
const ORANGE: Rgb = [247, 127, 0];
const BLUE: Rgb = [0, 119, 182];
const CYAN: Rgb = [0, 180, 216];
const TEAL: Rgb = [42, 157, 143];
const GREEN: Rgb = [6, 214, 160];
const PURPLE: Rgb = [106, 0, 244];
const PINK: Rgb = [255, 0, 170];
const YELLOW: Rgb = [255, 214, 10];

const sheet = (id: string, upright: { w: number; h: number }, region: Region, cubes: Cube[], aliens: Cube[]): FigureSheet =>
  ({ id, w: upright.w, h: upright.h, upright, region, cubes, aliens });

// Two solids in an L on the left; a decoy in sheet B's blue on the right.
export const SHEET_A = sheet('A', { w: 800, h: 560 }, { x: 0.08, y: 0.25, w: 0.38, h: 0.42 },
  [{ x: 90, y: 180, s: 70, color: RED }, { x: 160, y: 250, s: 70, color: ORANGE }], [{ x: 600, y: 180, s: 70, color: BLUE }]);
// Four solids in a T on the right; a decoy in sheet A's red on the left.
export const SHEET_B = sheet('B', { w: 840, h: 560 }, { x: 0.5, y: 0.25, w: 0.4, h: 0.42 },
  [{ x: 450, y: 300, s: 70, color: BLUE }, { x: 520, y: 300, s: 70, color: CYAN }, { x: 590, y: 300, s: 70, color: TEAL }, { x: 520, y: 230, s: 70, color: GREEN }],
  [{ x: 80, y: 180, s: 70, color: RED }]);
// Three solids photographed a quarter turn anticlockwise: stored 560 x 800, the figure needs a 90 degree clockwise turn.
const upR = sheet('R', { w: 800, h: 560 }, { x: 0.08, y: 0.25, w: 0.38, h: 0.42 },
  [{ x: 90, y: 180, s: 70, color: PURPLE }, { x: 160, y: 180, s: 70, color: PINK }, { x: 160, y: 250, s: 70, color: YELLOW }], [{ x: 600, y: 180, s: 70, color: ORANGE }]);
export const SHEET_R: FigureSheet = {
  ...upR, w: upR.upright.h, h: upR.upright.w, turn: 'ccw',
  region: { x: upR.region.y, y: 1 - upR.region.x - upR.region.w, w: upR.region.h, h: upR.region.w },
};
// The clipped page: the figure is cut off by the photo edge, so the photo call cannot place it (uncertain).
export const SHEET_D = sheet('D', { w: 720, h: 500 }, { x: 0, y: 0, w: 0.1, h: 0.1 }, [{ x: 650, y: 200, s: 60, color: [150, 75, 0] }], []);
// The text-only control: no figure at all.
export const SHEET_C = sheet('C', { w: 760, h: 520 }, { x: 0, y: 0, w: 0.1, h: 0.1 }, [], []);
// Two sections that both print question 1 (T107 review #3): the first has a diagram (two solids on the left), the second's
// figure is clipped by the photo edge, so the photo call cannot place it. Distinct colours; one sheet, two occurrences.
export const SHEET_E = sheet('E', { w: 780, h: 540 }, { x: 0.1, y: 0.2, w: 0.36, h: 0.3 },
  [{ x: 100, y: 130, s: 70, color: [0, 100, 0] }, { x: 170, y: 190, s: 70, color: [120, 0, 120] }], [{ x: 620, y: 400, s: 70, color: ORANGE }]);
export const STEM_E1 = '第一部分 1. 上面有几个正方体？';
export const STEM_E2 = '第二部分 1. 下面有几个正方体？';
// What a parent uploads to 补充原图 for the clipped question: one solid, a colour no sheet uses.
export const REATTACH = sheet('X', { w: 300, h: 220 }, { x: 0, y: 0, w: 1, h: 1 }, [{ x: 100, y: 60, s: 100, color: [20, 20, 20] }], []);

// ---- raster ----
const paint = (px: Uint8Array, w: number, { x, y, s: side, color }: { x: number; y: number; s: number; color: readonly number[] }) => {
  for (let j = y; j < y + side; j++) for (let i = x; i < x + side; i++) px.set(color, (j * w + i) * 3);
};

const raster = (s: FigureSheet): Uint8Array => {
  const { w, h } = s.upright;
  const px = new Uint8Array(w * h * 3).fill(255);
  const band = Math.round(h * 0.1); // a grey header band, where the printed title would be
  px.fill(225, 0, w * band * 3);
  [...s.cubes, ...s.aliens].forEach((block) => paint(px, w, block));
  return px;
};

const turnCcw = (px: Uint8Array, w: number, h: number): Uint8Array => {
  const out = new Uint8Array(px.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) out[((w - 1 - x) * h + y) * 3 + c] = px[(y * w + x) * 3 + c];
  return out;
};

// ---- PNG (node:zlib only) ----
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Buffer) => (b.reduce((c, v) => CRC[(c ^ v) & 0xff] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
const chunk = (type: string, data: Buffer): Buffer => {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const head = Buffer.alloc(4); head.writeUInt32BE(data.length);
  const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
};

export const png = (s: FigureSheet): Buffer => {
  const flat = raster(s);
  const px = s.turn === 'ccw' ? turnCcw(flat, s.upright.w, s.upright.h) : flat;
  const rows = Array.from({ length: s.h }, (_, y) => Buffer.concat([Buffer.from([0]), Buffer.from(px.subarray(y * s.w * 3, (y + 1) * s.w * 3))]));
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(s.w, 0); ihdr.writeUInt32BE(s.h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
};

// ---- independent expectations ----
export type Landmark = { color: Rgb; x: number; y: number }; // centre in the stored image
export const landmarks = (s: FigureSheet): Landmark[] => s.cubes.map(({ x, y, s: side, color }) => {
  const [cx, cy] = [x + side / 2, y + side / 2];
  return s.turn === 'ccw' ? { color, x: cy, y: s.upright.w - cx } : { color, x: cx, y: cy };
});

// The crop box the app should cut: the region plus 1.5 % of each image side, snapped outward to whole pixels (see the plan's
// "keeps a label that touches the box"). Written out again here on purpose.
export const expectedBox = (r: Region, w: number, h: number, pad = 0.015) => {
  const px = (v: number) => Math.round(v * 1e6) / 1e6; // 0.415 * 1000 must not become 415.00000000000006
  const x0 = Math.max(0, Math.floor(px((r.x - pad) * w))); const y0 = Math.max(0, Math.floor(px((r.y - pad) * h)));
  const x1 = Math.min(w, Math.ceil(px((r.x + r.w + pad) * w))); const y1 = Math.min(h, Math.ceil(px((r.y + r.h + pad) * h)));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

// Where a stored-image point lands in the saved crop (a clockwise quarter turn swaps the output sides).
export const inCrop = (p: { x: number; y: number }, box: { x: number; y: number; w: number; h: number }, turned: boolean) => {
  const [lx, ly] = [p.x - box.x, p.y - box.y];
  return turned ? { x: box.h - ly, y: lx, w: box.h, h: box.w } : { x: lx, y: ly, w: box.w, h: box.h };
};

// ---- scripted brain replies (the photo call's answer for each sheet) ----
type Answer = { student: string; correct: string; figure?: object; question?: string; skill?: string; check?: object };
const item = (a: Answer) => ({
  n: 1, question: a.question ?? STEM, student_answer: a.student, read_confidence: 0.95, correct_answer: a.correct, is_correct: a.student === a.correct,
  skill: a.skill ?? '观察物体', error_type: 'careless', check: a.check ?? { kind: 'none' }, ...(a.figure ? { figure: a.figure } : {}),
});
const reply = (a: Answer) => JSON.stringify({ subject: 'math', title: '观察物体', items: [item(a)] });
const twoSections = (s: FigureSheet) => JSON.stringify({ subject: 'math', title: '观察物体', items: [
  { ...item({ question: STEM_E1, student: '3', correct: '8', figure: { kind: 'diagram', regions: [s.region] } }) },
  { ...item({ question: STEM_E2, student: '2', correct: '9', figure: { kind: 'uncertain' } }) },
] });
const diagram = (s: FigureSheet, orientation?: 90) => ({ kind: 'diagram', regions: [s.region], ...(orientation ? { orientation } : {}) });

export const REPLIES: { sheet: FigureSheet; text: string }[] = [
  { sheet: SHEET_A, text: reply({ student: '3', correct: '2', figure: diagram(SHEET_A) }) },
  { sheet: SHEET_B, text: reply({ student: '3', correct: '4', figure: diagram(SHEET_B) }) },
  { sheet: SHEET_R, text: reply({ student: '2', correct: '3', figure: diagram(SHEET_R, 90) }) },
  { sheet: SHEET_D, text: reply({ student: '1', correct: '6', figure: { kind: 'uncertain' } }) },
  { sheet: SHEET_E, text: twoSections(SHEET_E) },
  { sheet: SHEET_C, text: reply({ question: '3 + 4 =', student: '7', correct: '7', skill: '20以内的加法', check: { kind: 'arith', expr: '3+4' }, figure: { kind: 'text-only' } }) },
];
