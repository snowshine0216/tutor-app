import type { ReactElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { readSteps } from './steps';

const q1: LessonQuestion = { n: 1, sentence: 'Count the pets.', meaning: '数一数宠物。', options: ['One'], keywords: [], prompt: '有几只？' };
const q2: LessonQuestion = { n: 2, sentence: 'Count the birds.', meaning: '数一数小鸟。', options: ['Two'], keywords: [], prompt: '有几只？' };
const lesson: Lesson = { id: 'photo', subject: 'english', questions: [q1, q2] };
const steps = readSteps(lesson);
const move = vi.fn();
const state = { index: 1 };

vi.mock('react', async (original) => {
  const real = await original<typeof import('react')>();
  return {
    ...real,
    useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, vi.fn()],
    useRef: (initial: unknown) => ({ current: initial }),
    useEffect: () => undefined,
  };
});

vi.mock('./useReadAlong', () => ({
  makeGo: () => vi.fn(),
  nextTarget: () => -1,
  useReadState: () => ({
    tutor: { followup: false, speech: { state: 'idle' } },
    steps, index: state.index, step: steps[state.index], current: lesson.questions[steps[state.index].kind === 'point' ? 0 : (steps[state.index] as { q: number }).q],
    autoMode: false, videoEnabled: false, videoBusy: false, toggleAuto: vi.fn(), toggleVideo: vi.fn(),
    slot: undefined, figureRef: undefined, figureWait: '', savedMistakes: {}, handleMistakeSaved: vi.fn(), orderedNs: [1, 2],
  }),
  useReadVoice: () => ({
    chat: { activity: 'idle', tools: {} },
    owner: { stop: vi.fn(), claim: vi.fn() },
    onQuestionReadComplete: () => undefined,
    move,
  }),
}));

import { ReadAlong } from './ReadAlong';
import { StepPanel } from './ReadParts';

type Node = ReactElement<{ children?: unknown; [k: string]: unknown }>;
const findEl = (node: unknown, pred: (el: Node) => boolean): Node | undefined => {
  if (Array.isArray(node)) return node.map(c => findEl(c, pred)).find(Boolean);
  if (!node || typeof node !== 'object' || !('props' in node)) return undefined;
  const el = node as Node;
  if (pred(el)) return el;
  const children = Array.isArray(el.props.children) ? el.props.children : [el.props.children];
  return children.map(c => findEl(c, pred)).find(Boolean);
};

// Unwrap ReadAlong -> Provider -> ReadView -> Step -> StepPanel so the real onBack handler runs.
const stepPanelAt = (index: number) => {
  state.index = index;
  const root = ReadAlong({ lesson }) as Node;
  const questions = (root.type as (p: unknown) => Node)(root.props);
  const view = questions.props.children as Node;
  const rendered = (view.type as (p: unknown) => Node)(view.props);
  const stepNode = findEl(rendered, el => typeof el.type === 'function' && el.type.name === 'Step')!;
  const panel = (stepNode.type as (p: unknown) => Node)(stepNode.props);
  return findEl(panel, el => el.type === StepPanel)!;
};

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('does not report an explanation when Back moves to the previous question', { meta: { guards: ['R363.24'] } }, () => {
  const fetch = vi.fn().mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch', fetch);
  (stepPanelAt(1).props.onBack as () => void)();
  expect(move).toHaveBeenLastCalledWith(0);
  expect(fetch).not.toHaveBeenCalled();
});
