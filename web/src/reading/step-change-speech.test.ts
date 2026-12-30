import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { makeReader, type ReadResponse } from '../voice/reader';
import { readSteps, spokenQuestion } from './steps';

const hook = vi.hoisted(() => {
  const h = {
    states: [] as unknown[], stateIdx: 0, refs: [] as { current: unknown }[], refIdx: 0,
    phase: 'idle' as 'idle' | 'connecting' | 'live',
    chatStart: vi.fn(), chatStop: vi.fn(), chatSay: vi.fn(),
    fetches: [] as { text: string; signal?: AbortSignal; resolve: (r: ReadResponse) => void }[],
    plays: [] as { onEnd: () => void; stop: ReturnType<typeof vi.fn> }[],
  };
  const useState = (initial: unknown) => {
    const i = h.stateIdx++;
    if (!(i in h.states)) h.states[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [h.states[i], (n: unknown) => { h.states[i] = typeof n === 'function' ? (n as (p: unknown) => unknown)(h.states[i]) : n; }];
  };
  const useRef = (initial: unknown) => (h.refs[h.refIdx++] ??= { current: initial });
  return Object.assign(h, { useState, useRef });
});

vi.mock('react', async (orig) => ({
  ...await orig<typeof import('react')>(),
  useState: hook.useState,
  useRef: hook.useRef,
  useEffect: () => undefined,
  useCallback: (fn: unknown) => fn,
  useMemo: (fn: () => unknown) => fn(),
}));

vi.mock('../api', () => ({ getSettings: async () => ({ settings: {} }) }));
vi.mock('../talk/useVoiceChat', () => ({
  useVoiceChat: () => ({
    phase: hook.phase, activity: 'idle', captions: { lines: [] },
    start: hook.chatStart, stop: hook.chatStop, say: hook.chatSay,
  }),
}));
vi.mock('../voice/playback', () => ({
  readAloud: makeReader({
    fetchStream: (text, signal) => new Promise<ReadResponse>((resolve) => { hook.fetches.push({ text, signal, resolve }); }),
    createStreamPlayer: () => ({ isAudioRunning: () => false, play: () => undefined, finish: () => undefined, stop: () => undefined }),
    prepareAudio: () => undefined,
    audioSession: { enter: () => undefined, restore: () => undefined },
    play: (_blob, onEnd) => { const p = { onEnd, stop: vi.fn() }; hook.plays.push(p); return { stop: p.stop }; },
    browser: (_text, _lang, onStart, onEnd) => { onStart(); return { stop: vi.fn(() => onEnd()) }; },
  }),
}));

import { TutorProvider, type Tutor } from '../tutor';
import { makeGo, useReadVoice, type ReadState } from './useReadAlong';
import { useQuestionList } from './useQuestionList';

const q = (n: number, sentence: string): LessonQuestion => ({ n, label: String(n), sentence, meaning: '', prompt: '', keywords: [], options: [] });
const lesson: Lesson = {
  id: 'step-stop-1',
  subject: 'english',
  points: [{ text: 'Box 1', explain: 'Explain 1' }, { text: 'Box 2', explain: 'Explain 2' }],
  questions: [q(1, 'First question?'), q(2, 'Second question?')],
};

const flush = () => new Promise((r) => setTimeout(r, 0));

const makeState = (startIndex: number) => {
  const steps = readSteps(lesson);
  const state = {
    orderedNs: [1, 2], steps, index: startIndex, step: steps[startIndex],
    current: lesson.questions[0], autoMode: true, slot: undefined,
    tutor: undefined as unknown as Tutor,
    setIndex: (i: number) => {
      state.index = i;
      state.step = steps[i];
      if (steps[i].kind === 'question') state.current = lesson.questions[steps[i].q];
    },
  };
  return state;
};

const makeHarness = (phase: 'idle' | 'live' = 'idle', startIndex = 0) => {
  hook.phase = phase;
  const state = makeState(startIndex);
  const render = () => {
    hook.stateIdx = 0; hook.refIdx = 0;
    state.tutor = (TutorProvider({ children: null }) as { props: { value: Tutor } }).props.value;
    const v = useReadVoice(lesson, state as unknown as ReadState);
    const list = useQuestionList({ lesson, focus: '', s: state as unknown as ReadState, v, closeTalk: () => undefined });
    return { tutor: state.tutor, v, list, go: makeGo(lesson, state as unknown as ReadState, v) };
  };
  return { state, render };
};

beforeEach(() => {
  hook.states = []; hook.stateIdx = 0; hook.refs = []; hook.refIdx = 0;
  hook.phase = 'idle'; hook.fetches = []; hook.plays = [];
  hook.chatStart.mockReset(); hook.chatStop.mockReset(); hook.chatSay.mockReset();
});

describe('T159 step change stops old voice (real useReadVoice + TutorProvider + makeReader)', () => {
  it('stops pending narration on 上一步 from Q2 to Q1 without starting new narration or opening the mic', { meta: { guards: ['R407.10'] } }, async () => {
    const h = makeHarness();
    h.render().list.openRow(1);
    expect(hook.fetches).toHaveLength(1);
    expect(hook.fetches[0].text).toBe(spokenQuestion(lesson.questions[1], 'english'));
    h.render().list.goBack();
    expect(h.state.index).toBe(2);
    expect(h.state.current.n).toBe(1);
    expect(hook.fetches[0].signal?.aborted).toBe(true);
    expect(hook.fetches).toHaveLength(1);
    hook.fetches[0].resolve({ kind: 'blob', blob: new Blob(['q2']) });
    await flush();
    expect(hook.plays).toHaveLength(0);
    expect(hook.chatStart).not.toHaveBeenCalled();
  });

  it('stops playing narration on 上一步 from Q2 to Q1 and never opens the mic in 自动模式', { meta: { guards: ['R407.11'] } }, async () => {
    const h = makeHarness();
    h.render().list.openRow(1);
    hook.fetches[0].resolve({ kind: 'blob', blob: new Blob(['q2']) });
    await flush();
    expect(hook.plays).toHaveLength(1);
    h.render().list.goBack();
    expect(h.state.current.n).toBe(1);
    expect(hook.plays[0].stop).toHaveBeenCalledOnce();
    expect(hook.fetches).toHaveLength(1);
    hook.plays[0].onEnd();
    expect(hook.chatStart).not.toHaveBeenCalled();
  });

  it('stops playing and pending narration on 下一个知识点 and 上一步 between 知识点', { meta: { guards: ['R407.12'] } }, async () => {
    const h = makeHarness('idle', 0);
    h.render().tutor.say('Explain 1', { speak: true, lang: 'zh', key: 'read:false:Explain 1' });
    hook.fetches[0].resolve({ kind: 'blob', blob: new Blob(['p1']) });
    await flush();
    expect(hook.plays).toHaveLength(1);
    h.render().list.moveTo(1);
    expect(h.state.index).toBe(1);
    expect(hook.plays[0].stop).toHaveBeenCalledOnce();

    h.render().tutor.say('Explain 2', { speak: true, lang: 'zh' });
    expect(hook.fetches).toHaveLength(2);
    h.render().list.goBack();
    expect(h.state.index).toBe(0);
    expect(hook.fetches[1].signal?.aborted).toBe(true);
  });

  it('keeps a live voice chat running on 上一步 and still reads a new question exactly once on go/moveTo/next', { meta: { guards: ['R407.13'] } }, () => {
    const live = makeHarness('live', 3);
    const stopSpy = vi.spyOn(live.render().tutor, 'stopSpeech');
    live.render().list.goBack();
    expect([live.state.current.n, hook.chatStop.mock.calls.length, stopSpy.mock.calls.length]).toEqual([1, 0, 0]);
    live.render().go(3, 'next');
    expect([hook.chatSay.mock.calls.length, hook.fetches.length]).toEqual([1, 0]);
    stopSpy.mockRestore();

    hook.states = []; hook.refs = []; hook.fetches = []; hook.plays = [];
    const idle = makeHarness('idle', 1);
    idle.render().list.moveTo(2);
    expect(hook.fetches).toHaveLength(1);
    idle.render().go(3, 'next');
    expect(hook.fetches).toHaveLength(2);
    idle.render().list.backToList();
    expect(hook.fetches[1].signal?.aborted).toBe(true);
  });
});
