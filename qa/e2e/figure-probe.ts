// Browser-side pixel probe for the figure-history journey: decode a served image in the page (the same decoder a parent's
// browser uses) and compare it with the independent expectations of figure-sheets.ts. A non-empty URL earns nothing.
import { expect, type Page } from '@playwright/test';
import { expectedBox, inCrop, landmarks, type FigureSheet, type Region, type Rgb } from './figure-sheets';

type Decoded = { w: number; h: number; samples: number[][]; counts: number[] };
const STRAY = 50; // pixels of a foreign colour tolerated per crop
const NEAR = 60; // colour distance after JPEG re-encoding of a flat square (centres are 35 px from any edge)

// qa has no DOM types: the page function is a string; every input is inlined as JSON.
const decode = (page: Page, url: string, points: { x: number; y: number }[], colors: readonly Rgb[]): Promise<Decoded> => page.evaluate<Decoded>(`(async () => {
  const bmp = await createImageBitmap(await (await fetch(${JSON.stringify(url)}, { cache: 'no-store' })).blob());
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext('2d'); ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const at = (x, y) => { const i = (Math.min(c.height - 1, Math.max(0, y)) * c.width + Math.min(c.width - 1, Math.max(0, x))) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const mean = (p) => { const s = [0, 0, 0]; let n = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { at(Math.round(p.x) + i, Math.round(p.y) + j).forEach((v, k) => { s[k] += v; }); n++; } return s.map((v) => v / n); };
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const counts = ${JSON.stringify(colors)}.map((col) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (far([d[i], d[i + 1], d[i + 2]], col) < ${NEAR / 2}) n++; return n; });
  return { w: c.width, h: c.height, samples: ${JSON.stringify(points)}.map(mean), counts };
})()`);

const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

type Expect = { region?: Region; pad?: number };

/** The saved image behind `url` is the figure of `sheet` (cut where `region` says), and holds no other sheet's landmarks. */
export const expectFigure = async (page: Page, url: string, sheet: FigureSheet, others: readonly FigureSheet[], o: Expect = {}): Promise<void> => {
  const box = expectedBox(o.region ?? sheet.region, sheet.w, sheet.h, o.pad);
  const marks = landmarks(sheet).map((m) => ({ ...m, at: inCrop(m, box, sheet.turn === 'ccw') }));
  const foreign = [...others.flatMap((s) => s.cubes.map((c) => c.color)), ...sheet.aliens.map((a) => a.color)];
  const got = await decode(page, url, marks.map((m) => m.at), foreign);
  expect(Math.abs(got.w - marks[0].at.w), `${sheet.id}: crop width ${got.w} vs ${marks[0].at.w}`).toBeLessThanOrEqual(2);
  expect(Math.abs(got.h - marks[0].at.h), `${sheet.id}: crop height ${got.h} vs ${marks[0].at.h}`).toBeLessThanOrEqual(2);
  marks.forEach((m, i) => expect(dist(got.samples[i], m.color), `${sheet.id}: landmark ${i} is ${got.samples[i].map(Math.round)}, expected ${m.color}`).toBeLessThan(NEAR));
  // JPEG edges between two landmarks can blend into a stray pixel; a whole foreign square is 4 900 px or more.
  got.counts.forEach((n, i) => expect(n, `${sheet.id}: another sheet's colour ${foreign[i]} appears in this crop`).toBeLessThan(STRAY));
};
