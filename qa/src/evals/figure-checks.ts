// figure.extract scoring, independent of model grading and explanation quality. Pure: expected regions come from the fixture
// truth, never from the parser's own output. Synthetic replay cannot establish live localization accuracy.
import type { FigureInfo, FigureRegion } from '@tutor/shared';

export type FigureTruth = { id: string; kind: 'text-only' | 'diagram' | 'uncertain'; regions: FigureRegion[] };
export type FigureGot = { id: string; figure: FigureInfo | undefined };

const same = (a: FigureRegion, b: FigureRegion) => (['x', 'y', 'w', 'h'] as const).every((k) => Math.abs(a[k] - b[k]) < 1e-9);
const regionsOf = (f: FigureInfo | undefined): FigureRegion[] => (f?.kind === 'diagram' ? f.regions : []);

// Named failures: a figure that vanished, one that landed on the other sheet's item, or a picture folded into the text.
export const checkFigures = (truth: readonly FigureTruth[], got: readonly FigureGot[]): string[] =>
  truth.flatMap((t) => {
    const f = got.find((g) => g.id === t.id)?.figure;
    if (t.kind !== 'diagram') return f?.kind === t.kind || (t.kind === 'text-only' && f === undefined) ? [] : [`figure-wrong-kind:${t.id}`];
    if (!f || f.kind === 'text-only') return [`figure-dropped:${t.id}`];
    if (f.kind === 'uncertain') return [`figure-uncertain:${t.id}`];
    if (regionsOf(f).length === t.regions.length && t.regions.every((r, i) => same(r, regionsOf(f)[i]))) return [];
    const other = truth.find((o) => o.id !== t.id && o.kind === 'diagram' && o.regions.every((r, i) => same(r, regionsOf(f)[i] ?? { x: -1, y: -1, w: 0, h: 0 })));
    return [other ? `figure-swapped:${t.id}` : `figure-region-off:${t.id}`];
  });

// A visual question whose stem has been merged into text: the stem says "look at the picture" but the item carries no figure.
export const checkNotTextMerged = (stems: Readonly<Record<string, string>>, got: readonly FigureGot[]): string[] =>
  got.flatMap((g) => (/正方体|图中|如图|看图/.test(stems[g.id] ?? '') && !g.figure ? [`figure-text-merged:${g.id}`] : []));
