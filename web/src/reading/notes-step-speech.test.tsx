import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lesson } from '@tutor/shared';
import type { ReactNode } from 'react';
import { makeReader, type ReadResponse } from '../voice/reader';

const hook = vi.hoisted(() => {
  const h = {
    states: [] as unknown[], stateIdx: 0, refs: [] as { current: unknown }[], refIdx: 0,
    tutor: undefined as unknown,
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
  useContext: () => hook.tutor,
}));

vi.mock('../api', () => ({ getSettings: async () => ({ settings: {} }) }));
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
import { NotesOnly } from './NotesOnly';

const lesson: Lesson = {
  id: 'notes-stop-1',
  subject: 'english',
  points: [
    { text: 'Key 1', explain: 'Explain 1' },
    { text: 'Key 2', explain: 'Explain 2' },
  ],
  questions: [],
};

const findButton = (node: ReactNode, label: string): (() => void) | undefined => {
  if (!node || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map((c) => findButton(c, label)).find(Boolean);
  const el = node as { type?: unknown; props?: { children?: ReactNode; onClick?: () => void } };
  if (el.type === 'button' && el.props?.children === label) return el.props.onClick;
  return findButton(el.props?.children, label);
};

const render = () => {
  hook.stateIdx = 0; hook.refIdx = 0;
  const tutor = (TutorProvider({ children: null }) as { props: { value: Tutor } }).props.value;
  hook.tutor = tutor;
  const tree = NotesOnly({ lesson });
  return { tutor, tree };
};

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  hook.states = []; hook.stateIdx = 0; hook.refs = []; hook.refIdx = 0;
  hook.fetches = []; hook.plays = [];
});

describe('NotesOnly step change stops old voice', () => {
  it('stops pending and playing narration on 下一个知识点 and 上一步 in NotesOnly', { meta: { guards: ['R407.14'] } }, async () => {
    const first = render();
    first.tutor.say('Explain 1', { speak: true, lang: 'zh', key: 'read:false:Explain 1' });
    expect(hook.fetches).toHaveLength(1);
    findButton(first.tree, '下一个知识点')?.();
    expect(hook.fetches[0].signal?.aborted).toBe(true);

    const second = render();
    second.tutor.say('Explain 2', { speak: true, lang: 'zh', key: 'read:false:Explain 2' });
    hook.fetches[1].resolve({ kind: 'blob', blob: new Blob(['k2']) });
    await flush();
    expect(hook.plays).toHaveLength(1);
    findButton(second.tree, '上一步')?.();
    expect(hook.plays[0].stop).toHaveBeenCalledOnce();
  });
});
