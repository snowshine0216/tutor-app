import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { readSteps } from './steps';

const hook = vi.hoisted(() => ({
  states: [] as unknown[], stateIdx: 0, refs: [] as { current: unknown }[], refIdx: 0,
  effects: [] as { fn: () => unknown; deps: unknown[] }[], cleanups: [] as (() => void)[], makeGo: vi.fn(), goCall: vi.fn(),
}));

vi.mock('react', async (orig) => {
  const real = await orig<typeof import('react')>();
  return {
    ...real,
    useState: (initial: unknown) => {
      const i = hook.stateIdx++;
      if (!(i in hook.states)) hook.states[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      return [hook.states[i], (next: unknown) => { hook.states[i] = typeof next === 'function' ? (next as (p: unknown) => unknown)(hook.states[i]) : next; }];
    },
    useRef: (initial: unknown) => {
      const i = hook.refIdx++;
      if (!(i in hook.refs)) hook.refs[i] = { current: initial };
      return hook.refs[i];
    },
    useEffect: (fn: () => void, deps: unknown[]) => { hook.effects.push({ fn, deps }); },
  };
});
vi.mock('./useReadAlong', () => ({ makeGo: (...args: unknown[]) => hook.makeGo(...args) }));

import { useQuestionList } from './useQuestionList';
import type { ReadState, ReadVoice } from './useReadAlong';

const q = (n: number, label = String(n)): LessonQuestion => ({ n, label, sentence: `Question ${label}?`, meaning: '', prompt: '', keywords: [], options: [] });
const lesson: Lesson = { id: 'uql-1', subject: 'english', points: [{ text: 'Box', explain: 'e' }], questions: [q(1), q(2)] };

const makeMocks = (speech: { state: string; key?: string }) => {
  const steps = readSteps(lesson);
  const s = { steps, index: 0, step: steps[0], current: lesson.questions[0], tutor: { speech, stopSpeech: vi.fn() } };
  const move = vi.fn((idx: number) => { s.index = idx; s.step = steps[idx]; if (steps[idx].kind === 'question') s.current = lesson.questions[steps[idx].q]; });
  const v = { chat: { activity: 'idle', stop: vi.fn() }, stopChatBeforeRead: vi.fn(), cancelListen: vi.fn(), nav: { move: vi.fn() }, move };
  const nodes = { heading: { scrollIntoView: vi.fn(), focus: vi.fn() }, row0: { scrollIntoView: vi.fn(), focus: vi.fn() }, row1: { scrollIntoView: vi.fn(), focus: vi.fn() } };
  return { s, v, nodes, closeTalk: vi.fn(), onMarkSeen: vi.fn() };
};

const setup = (focus = '', speech: { state: string; key?: string } = { state: 'idle' }) => {
  const m = makeMocks(speech);
  const render = () => {
    hook.stateIdx = 0; hook.refIdx = 0; hook.effects = [];
    const ctrl = useQuestionList({ lesson, focus, s: m.s as unknown as ReadState, v: m.v as unknown as ReadVoice, closeTalk: m.closeTalk, onMarkSeen: m.onMarkSeen });
    ctrl.headingRef.current = m.nodes.heading as unknown as HTMLHeadingElement;
    ctrl.setRowRef('q:0', m.nodes.row0 as unknown as HTMLButtonElement);
    ctrl.setRowRef('q:1', m.nodes.row1 as unknown as HTMLButtonElement);
    hook.effects.forEach((e) => {
      const cleanup = e.fn();
      if (typeof cleanup === 'function') hook.cleanups.push(cleanup as () => void);
    });
    return ctrl;
  };
  return { ...m, ...m.nodes, render };
};

const setStep = (t: ReturnType<typeof setup>, idx: number) => {
  t.s.index = idx; t.s.step = t.s.steps[idx];
  if (t.s.steps[idx].kind === 'question') t.s.current = lesson.questions[t.s.steps[idx].q];
};

beforeEach(() => {
  hook.states = []; hook.stateIdx = 0; hook.refs = []; hook.refIdx = 0; hook.effects = []; hook.cleanups = [];
  hook.goCall = vi.fn(); hook.makeGo.mockReset().mockReturnValue(hook.goCall);
});

const checkStaleFollowNext = (leave: (ctrl: ReturnType<ReturnType<typeof setup>['render']>) => void) => {
  hook.states = []; hook.refs = []; hook.goCall = vi.fn(); hook.makeGo.mockReset().mockReturnValue(hook.goCall);
  const t = setup('');
  t.render().openRow(0);
  setStep(t, 1);
  const open = t.render();
  const askedAt = open.place();
  leave(open);
  hook.goCall.mockClear();
  open.followNext(2, askedAt);
  expect(hook.goCall).not.toHaveBeenCalled();
  return t;
};

describe('useQuestionList', () => {
  it('starts in list with no scroll/focus and does not mark seen while on list or point', { meta: { guards: ['R406.12'] } }, () => {
    const t = setup('');
    const ctrl = t.render();
    expect([ctrl.hasList, ctrl.showList]).toEqual([true, true]);
    expect(t.onMarkSeen).not.toHaveBeenCalled();
    expect(t.heading.scrollIntoView).not.toHaveBeenCalled();
    expect(t.row0.scrollIntoView).not.toHaveBeenCalled();
  });

  it('opens a row with forward go, focuses heading, marks seen, and backToList stops all and focuses the row', { meta: { guards: ['R406.13'] } }, () => {
    const t = setup('');
    t.render().openRow(1);
    expect(hook.goCall).toHaveBeenCalledWith(2, 'forward');
    setStep(t, 2);
    const open = t.render();
    expect([open.showList, t.onMarkSeen.mock.calls.at(-1)]).toEqual([false, [2]]);
    expect(t.heading.scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect(t.heading.focus).toHaveBeenCalledWith({ preventScroll: true });
    open.backToList();
    expect([t.closeTalk.mock.calls.length, t.s.tutor.stopSpeech.mock.calls.length, t.v.stopChatBeforeRead.mock.calls.length, t.v.nav.move.mock.calls.length]).toEqual([2, 1, 1, 1]);
    expect(t.render().showList).toBe(true);
    expect(t.row1.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('blocks openRow when pageBusy and stops media when stepping back to a 知识点', { meta: { guards: ['R406.14'] } }, () => {
    setup('', { state: 'loading', key: 'read:1' }).render().openRow(0);
    expect(hook.goCall).not.toHaveBeenCalled();
    const t = setup('');
    t.render().openRow(0);
    setStep(t, 1);
    t.render().goBack();
    expect([t.closeTalk.mock.calls.length, t.s.tutor.stopSpeech.mock.calls.length, t.v.stopChatBeforeRead.mock.calls.length, t.v.nav.move.mock.calls.length]).toEqual([2, 1, 1, 1]);
    expect(t.render().showList).toBe(true);
  });

  it('marks seen on mount when opened via 想看哪一题 without scrolling', { meta: { guards: ['R406.15'] } }, () => {
    const t = setup('2');
    setStep(t, 2);
    expect(t.render().showList).toBe(false);
    expect(t.onMarkSeen).toHaveBeenCalledWith(2);
    expect(t.heading.scrollIntoView).not.toHaveBeenCalled();
    expect(t.heading.focus).not.toHaveBeenCalled();
  });

  it('opens the question, hides the list, and marks seen when voice or typed 下一题 moves off a 知识点 with the list', { meta: { guards: ['R406.19'] } }, () => {
    const voice = setup('');
    const listCtrl = voice.render();
    expect(listCtrl.showList).toBe(true);
    listCtrl.openFromVoice(2);
    setStep(voice, 2);
    expect(voice.render().showList).toBe(false);
    expect(voice.onMarkSeen).toHaveBeenLastCalledWith(2);

    const typed = setup('');
    const typedCtrl = typed.render();
    const askedAt = typedCtrl.place();
    typedCtrl.followNext(2, askedAt);
    expect(hook.goCall).toHaveBeenCalledWith(2, 'next');
    setStep(typed, 2);
    expect(typed.render().showList).toBe(false);
    expect(typed.onMarkSeen).toHaveBeenLastCalledWith(2);
  });

  it('refuses a late followNext after backToList, openRow, or moveTo, and cancels pending listen hand-overs on backToList', { meta: { guards: ['R406.20'] } }, () => {
    const backed = checkStaleFollowNext((c) => c.backToList());
    expect(backed.v.cancelListen).toHaveBeenCalledTimes(1);
    checkStaleFollowNext((c) => c.openRow(1));
    checkStaleFollowNext((c) => c.moveTo(2, 'next'));
  });

  it('counts leaving 拍照读题 (unmount, tab change, new photo) as a move so a late followNext neither moves nor speaks', { meta: { guards: ['R406.24'] } }, () => {
    const t = setup('');
    t.render().openRow(0);
    setStep(t, 1);
    hook.cleanups = [];
    const open = t.render();
    const askedAt = open.place();
    hook.cleanups.forEach((fn) => fn());
    hook.goCall.mockClear();
    open.followNext(2, askedAt);
    expect(hook.goCall).not.toHaveBeenCalled();
    expect(t.v.move).not.toHaveBeenCalled();
    expect(t.s.tutor.stopSpeech).not.toHaveBeenCalled();
  });
});
