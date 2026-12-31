import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { makeReader, type ReadResponse } from '../voice/reader';
import { readSteps, spokenQuestion } from './steps';

const hook = vi.hoisted(() => {
  const h = {
    states: [] as unknown[], stateIdx: 0, refs: [] as { current: unknown }[], refIdx: 0,
    fetches: [] as { text: string; signal?: AbortSignal; resolve: (r: ReadResponse) => void; reject: (e: unknown) => void }[],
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
vi.mock('../voice/playback', () => ({
  readAloud: makeReader({
    fetchStream: (text, signal) => new Promise<ReadResponse>((resolve, reject) => { hook.fetches.push({ text, signal, resolve, reject }); }),
    createStreamPlayer: () => ({ isAudioRunning: () => false, play: () => undefined, finish: () => undefined, stop: () => undefined }),
    prepareAudio: () => undefined,
    audioSession: { enter: () => undefined, restore: () => undefined },
    play: (_blob, onEnd) => { const p = { onEnd, stop: vi.fn() }; hook.plays.push(p); return { stop: p.stop }; },
    browser: (_text, _lang, onStart, onEnd) => { onStart(); return { stop: vi.fn(() => onEnd()) }; },
  }),
}));

import { TutorProvider, type Tutor } from '../tutor';
import { makeGo, type ReadState, type ReadVoice } from './useReadAlong';

const q = (n: number, sentence: string): LessonQuestion => ({ n, label: String(n), sentence, meaning: '', prompt: '', keywords: [], options: [] });
const lesson: Lesson = { id: 'qns-1', subject: 'english', points: [{ text: 'Box', explain: 'e' }], questions: [q(1, 'First question?'), q(2, 'Second question?')] };

const renderTutor = (): Tutor => {
  hook.stateIdx = 0; hook.refIdx = 0;
  return (TutorProvider({ children: null }) as { props: { value: Tutor } }).props.value;
};

const makeHarness = () => {
  const steps = readSteps(lesson);
  const s = { steps, index: 0, step: steps[0], current: lesson.questions[0], tutor: renderTutor() };
  const v = {
    move: (i: number) => {
      s.tutor.stopSpeech();
      s.index = i;
      s.step = steps[i];
      if (steps[i].kind === 'question') s.current = lesson.questions[steps[i].q];
    },
  };
  const go = (i: number) => {
    s.tutor = renderTutor();
    makeGo(lesson, s as unknown as ReadState, v as unknown as ReadVoice)(i);
  };
  return { v, go, tutorNow: renderTutor };
};

const flush = () => new Promise((r) => setTimeout(r, 0));

const verifyReplaced = async (h: ReturnType<typeof makeHarness>, firstLabel: string, secondLabel: string) => {
  expect(hook.fetches).toHaveLength(2);
  expect(hook.fetches[0].signal?.aborted).toBe(true);
  expect(hook.fetches[1].text).toBe(secondLabel);
  expect(h.tutorNow().bubble).toBe(secondLabel);
  hook.fetches[0].resolve({ kind: 'blob', blob: new Blob([firstLabel]) });
  await flush();
  expect(hook.plays).toHaveLength(0);
  hook.fetches[1].resolve({ kind: 'blob', blob: new Blob([secondLabel]) });
  await flush();
  expect(hook.plays).toHaveLength(1);
};

beforeEach(() => {
  hook.states = []; hook.stateIdx = 0; hook.refs = []; hook.refIdx = 0;
  hook.fetches = []; hook.plays = [];
});

describe('quick navigation while reading aloud is loading (real TutorProvider + makeReader)', () => {
  it('stops question 1 when 下一题 taps question 2 during loading and reads only question 2', { meta: { guards: ['R406.25'] } }, async () => {
    const h = makeHarness();
    h.go(1);
    h.go(2);
    await verifyReplaced(h, spokenQuestion(lesson.questions[0], 'english'), spokenQuestion(lesson.questions[1], 'english'));
  });

  it('handles 学会了，看题目 followed by quick 下一题', async () => {
    const h = makeHarness();
    h.go(1);
    h.go(2);
    await verifyReplaced(h, spokenQuestion(lesson.questions[0], 'english'), spokenQuestion(lesson.questions[1], 'english'));
  });

  it('cancels an old loading reading when 上一步 is followed quickly by 下一题', async () => {
    const h = makeHarness();
    h.go(2);
    h.v.move(1);
    h.go(2);
    await verifyReplaced(h, spokenQuestion(lesson.questions[1], 'english'), spokenQuestion(lesson.questions[1], 'english'));
  });
});
