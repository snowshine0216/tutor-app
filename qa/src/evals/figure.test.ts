import { expect, it } from 'vitest';
import { checkFigures, checkNotTextMerged } from './figure-checks';
import { figureJobs, stems, truth } from './figure-jobs';

const A = truth[0].regions, B = truth[1].regions;
const diagram = (regions: typeof A) => ({ kind: 'diagram' as const, regions });
const got = (a: unknown, b: unknown) => [{ id: 'sheetA-1', figure: a as never }, { id: 'sheetB-1', figure: b as never }];

it('T107 C1 scripted extraction controls pass through production readLesson and gradePhoto', async () => {
  expect(await figureJobs()).toEqual({ figureGrading: [], figureSameStem: [], figureOldRecording: [], figureReading: [], figureTextMerged: [] });
});

it('T107 C1 seeded defects each raise their own named failure', () => {
  const two = truth.slice(0, 2);
  expect(checkFigures(two, got(diagram(A), diagram(B)))).toEqual([]);
  expect(checkFigures(two, got(undefined, diagram(B)))).toEqual(['figure-dropped:sheetA-1']); // dropped
  expect(checkFigures(two, got(diagram(B), diagram(A)))).toEqual(['figure-swapped:sheetA-1', 'figure-swapped:sheetB-1']); // swapped
  expect(checkFigures(two, got(diagram([{ x: 0.3, y: 0.3, w: 0.3, h: 0.25 }]), diagram(B)))).toEqual(['figure-region-off:sheetA-1']);
  expect(checkFigures(two, got({ kind: 'uncertain' }, diagram(B)))).toEqual(['figure-uncertain:sheetA-1']);
  expect(checkNotTextMerged(stems, [{ id: 'sheetA-1', figure: undefined }])).toEqual(['figure-text-merged:sheetA-1']); // picture folded into text
  expect(checkNotTextMerged(stems, [{ id: 'control-1', figure: undefined }])).toEqual([]);
});
