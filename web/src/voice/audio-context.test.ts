import { describe, it, expect } from 'vitest';
import { createAudioLifecycle } from './audio-context';

const fakeCtx = (initial: AudioContextState) => {
  let state = initial;
  let resumes = 0;
  return {
    get state() { return state; },
    setState: (s: AudioContextState) => { state = s; },
    resume: () => { resumes += 1; return Promise.resolve(); },
    resumes: () => resumes,
  };
};

describe('createAudioLifecycle (iPad audio context)', () => {
  it('resumes whenever state is suspended or interrupted, not when running', () => {
    const ctx = fakeCtx('suspended');
    const life = createAudioLifecycle({ create: () => ctx as unknown as AudioContext });
    life.prepare();
    expect(ctx.resumes()).toBe(1);
    ctx.setState('interrupted' as AudioContextState);
    life.prepare();
    expect(ctx.resumes()).toBe(2);
    ctx.setState('running');
    life.prepare();
    expect(ctx.resumes()).toBe(2);
  });

  it('wires pointerdown listener with capture and without once so every tap resumes', () => {
    const calls: Array<{ type: string; opts: unknown; fn: () => void }> = [];
    const ctx = fakeCtx('interrupted' as AudioContextState);
    const target = {
      addEventListener: (type: string, fn: () => void, opts: unknown) => calls.push({ type, opts, fn }),
    };
    const life = createAudioLifecycle({ create: () => ctx as unknown as AudioContext });
    life.bindPointerDown(target);
    expect(calls).toHaveLength(1);
    expect(calls[0].type).toBe('pointerdown');
    expect(calls[0].opts).toEqual({ capture: true });
    calls[0].fn();
    calls[0].fn();
    expect(ctx.resumes()).toBe(2);
  });
});
