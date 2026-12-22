// Scripted figure.extract controls through the production readLesson and gradePhoto paths (no model, no spend).
import type { BrainDeps } from '../../../backend/src/brain/call';
import { fakeProvider } from '../../../backend/src/brain/fake';
import { gradePhoto } from '../../../backend/src/brain/grade';
import { readLesson } from '../../../backend/src/brain/reading';
import { checkFigures, checkNotTextMerged, type FigureGot, type FigureTruth } from './figure-checks';

const STEM = '数一数，有几个正方体？';
const image = { mime: 'image/png', base64: 'iVBORw0KGgo=' };
// Independent expected regions: sheet A has its solids on the left, sheet B on the right, same wording.
export const truth: FigureTruth[] = [
  { id: 'sheetA-1', kind: 'diagram', regions: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.25 }] },
  { id: 'sheetB-1', kind: 'diagram', regions: [{ x: 0.55, y: 0.2, w: 0.3, h: 0.25 }] },
  { id: 'control-1', kind: 'text-only', regions: [] },
  { id: 'clipped-1', kind: 'uncertain', regions: [] },
];
export const stems: Record<string, string> = { 'sheetA-1': STEM, 'sheetB-1': STEM, 'control-1': '3 + 4 = ?', 'clipped-1': STEM };

const item = (n: number, question: string, figure?: unknown) => ({
  n, question, student_answer: '2', correct_answer: '2', is_correct: true, check: { kind: 'none' }, ...(figure ? { figure } : {}),
});
const sheet = (items: unknown[]) => JSON.stringify({ subject: 'math', title: '认识图形', items });
const diagram = (r: object) => ({ kind: 'diagram', regions: [r] });
const lesson = JSON.stringify({ subject: 'math', visibleLabels: ['1', '2'], questions: [
  { label: '1', kind: 'other', sentence: STEM, meaning: '数正方体', prompt: '有几个？', figure: diagram(truth[0].regions[0]) },
  { label: '2', kind: 'other', sentence: '3 + 4 = ?', meaning: '算一算', prompt: '等于几？', figure: { kind: 'text-only' } },
] });

const scriptedReplies = () => fakeProvider([
  sheet([item(1, STEM, diagram(truth[0].regions[0]))]),
  sheet([item(1, STEM, diagram(truth[1].regions[0]))]),
  sheet([item(1, '3 + 4 = ?', { kind: 'text-only' })]),
  sheet([item(1, STEM, diagram({ x: 0.8, y: 0.1, w: 0.4, h: 0.3 }))]),
  sheet([item(1, STEM)]), // an old recording without the field
  lesson,
]);

export const figureJobs = async (): Promise<Record<string, string[]>> => {
  const provider = scriptedReplies();
  // The figure controls run with the feature explicitly ON (FIGURES_ENABLED): off, the pipeline ignores figure fields (T108).
  const d: BrainDeps = { provider, now: () => new Date(), record: () => {}, effort: 'low', figures: true };
  const run = async (id: string): Promise<FigureGot> => ({ id, figure: (await gradePhoto(d, { image, subject: 'auto' })).items[0].figure });
  const got = [await run('sheetA-1'), await run('sheetB-1'), await run('control-1'), await run('clipped-1')];
  const old = await run('old-1');
  const read = await readLesson(d, image, '', '');
  return {
    figureGrading: checkFigures(truth, got),
    figureSameStem: got[0].figure && got[1].figure && JSON.stringify(got[0].figure) !== JSON.stringify(got[1].figure) ? [] : ['same-stem-figures-merged'],
    figureOldRecording: old.figure === undefined ? [] : ['old-recording-gained-a-figure'],
    figureReading: checkFigures([truth[0], truth[2]], [{ id: 'sheetA-1', figure: read.questions[0].figure }, { id: 'control-1', figure: read.questions[1].figure }]),
    figureTextMerged: checkNotTextMerged({ 'sheetA-1': STEM }, [got[0]]),
  };
};
