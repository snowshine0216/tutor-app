import { describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';

const hook = vi.hoisted(() => ({
  effects: [] as { fn: () => unknown; deps: unknown[] }[],
  refs: [] as { current: unknown }[], refIdx: 0,
}));

vi.mock('react', async (orig) => {
  const real = await orig<typeof import('react')>();
  return {
    ...real,
    useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, vi.fn()],
    useRef: (initial: unknown) => {
      const i = hook.refIdx++;
      if (!(i in hook.refs)) hook.refs[i] = { current: initial };
      return hook.refs[i];
    },
    useEffect: (fn: () => unknown, deps: unknown[]) => { hook.effects.push({ fn, deps }); },
  };
});
vi.mock('./video', async (orig) => ({
  ...await orig<typeof import('./video')>(),
  videoAvailable: () => Promise.resolve({ available: true, enabled: true, estimateCny: 1.5 }),
}));
vi.mock('../tutor', () => ({ useFollowupOn: () => false }));

import { VideoHelp } from './VideoHelp';

const findVideo = (node: ReactNode): ReactElement<{ ref?: { current: unknown } }> | null => {
  if (Array.isArray(node)) {
    for (const child of node) { const hit = findVideo(child); if (hit) return hit; }
    return null;
  }
  if (!isValidElement<{ children?: ReactNode; ref?: { current: unknown } }>(node)) return null;
  if (node.type === 'video') return node;
  return findVideo(node.props.children);
};

describe('VideoHelp pause effect', () => {
  it('wires video ref and pauses it when paused becomes true', () => {
    hook.effects = []; hook.refs = []; hook.refIdx = 0;
    const task = { taskId: 't1', status: 'SUCCEEDED' as const, url: 'https://example.test/v.mp4', estimateCny: 1.5 };
    const el = VideoHelp({ topic: 'math', started: task, paused: false });
    const video = findVideo(el);
    expect(video?.props.ref).toBeDefined();
    const pause = vi.fn();
    video!.props.ref!.current = { pause };
    hook.effects.forEach((e) => e.fn());
    expect(pause).not.toHaveBeenCalled();

    hook.effects = []; hook.refIdx = 0;
    VideoHelp({ topic: 'math', started: task, paused: true });
    hook.effects.forEach((e) => e.fn());
    expect(pause).toHaveBeenCalledOnce();
  });
});
