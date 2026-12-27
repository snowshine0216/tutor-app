import { Children, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { QuestionCard, StepPanel, forwardLabel } from './ReadParts';
import { readSteps, type ReadStep } from './steps';
import { reportExplanation } from './explain-taps';

type Click = { label: string; onClick: () => void };
const probe = vi.hoisted(() => ({ capture: vi.fn<(props: Click) => void>(), say: vi.fn() }));
vi.mock('../tutor', () => ({ useTutor: () => ({ speech: { state: 'idle' }, say: probe.say }) }));
vi.mock('../components/ListenButton', () => ({
  listenState: () => 'idle',
  ListenButton: (props: Click) => { probe.capture(props); return <button>{props.label}</button>; },
}));

const first: LessonQuestion = { n: 1, sentence: 'Count the pets.', meaning: '数一数宠物。', options: ['One'], keywords: [], prompt: '有几只？' };
const lesson: Lesson = { id: 'photo', subject: 'english', questions: [first, { ...first, n: 2 }] };
const onTrack = () => reportExplanation(lesson.id, first.n);
const go = vi.fn();
const back = vi.fn();
const render = (node: ReactNode) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
const panel = (step: ReadStep, subject: Lesson['subject'] = 'english') => StepPanel({
  step, index: 1, points: 1, current: first, subject, busy: false,
  forward: forwardLabel(step, readSteps({ ...lesson, subject })[1]), next: 2, onBack: back, onGo: go, onExplain: onTrack,
});

const buttons = (node: ReactNode): Click[] => Children.toArray(node).flatMap(child => {
  if (!isValidElement<{ children?: ReactNode; onClick?: () => void }>(child)) return [];
  if (child.type === 'button') return [{ label: String(child.props.children), onClick: child.props.onClick! }];
  return buttons(child.props.children);
});

const audio = (name: string) => probe.capture.mock.calls.map(([button]) => button).find(b => b.label === name)!;
const tap = (node: ReactNode, name: string) => buttons(node).find(b => b.label === name)!.onClick();

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('reports opening a meaning and playing its explanation, but not Back, Next, original, options or a knowledge explanation', { meta: { guards: ['R363.10'] } }, () => {
  const fetch = vi.fn().mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch', fetch);
  const question = panel({ kind: 'question', q: 0 });
  const meaning = panel({ kind: 'meaning', q: 0 });
  tap(question, '看整句意思');
  render(meaning);
  audio('听讲解').onClick();
  tap(meaning, '上一步');
  tap(meaning, '下一题');
  render(panel({ kind: 'point', text: 'Original', explain: 'Meaning' }));
  render(<QuestionCard q={first} at={1} of={2} subject="english" />);
  for (const [control] of probe.capture.mock.calls.slice(1)) control.onClick();
  expect(fetch.mock.calls.map(([url, init]) => [url, JSON.parse(init.body)])).toEqual([
    ['/api/read/explained', { id: 'photo', n: 1 }], ['/api/read/explained', { id: 'photo', n: 1 }],
  ]);
});

it('keeps reading English maths in Chinese without reporting an explanation', { meta: { guards: ['R363.11'] } }, () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect(render(panel({ kind: 'question', q: 0 }, 'math'))).not.toContain('看整句意思');
  render(<QuestionCard q={first} at={1} of={2} subject="math" />);
  audio('听中文题意').onClick();
  expect(fetch).not.toHaveBeenCalled();
  expect(probe.say).toHaveBeenCalledWith(first.meaning, expect.objectContaining({ speak: true, lang: 'zh' }));
});

it('opens the step and plays immediately during a pending request, then silently retries a rejected request', { meta: { guards: ['R363.12'] } }, async () => {
  const fetch = vi.fn().mockReturnValueOnce(new Promise<Response>(() => undefined)).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(new Response('{}'));
  vi.stubGlobal('fetch', fetch);
  tap(panel({ kind: 'question', q: 0 }), '看整句意思');
  expect(go).toHaveBeenCalledWith(2);
  const meaning = panel({ kind: 'meaning', q: 0 });
  const markup = render(meaning);
  audio('听讲解').onClick();
  expect(probe.say).toHaveBeenCalledTimes(1);
  tap(meaning, '下一题');
  expect(go).toHaveBeenLastCalledWith(2, 'next');
  await Promise.resolve();
  audio('听讲解').onClick();
  expect(probe.say).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(render(meaning)).toBe(markup);
});
