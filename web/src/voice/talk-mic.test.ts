import { describe, expect, it, vi } from 'vitest';
import { openTalkMic, type TalkMicDeps } from './talk-mic';

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
};

const makeCtxMocks = (order: string[]) => {
  let ctxState: AudioContextState = 'suspended';
  const closeCtx = vi.fn(async () => { ctxState = 'closed'; order.push('ctx.close'); });
  const resumeCtx = vi.fn(async () => { ctxState = 'running'; order.push('ctx.resume'); });
  const createCtx = vi.fn(() => {
    order.push('new AudioContext');
    return { get state() { return ctxState; }, resume: resumeCtx, close: closeCtx } as unknown as AudioContext;
  });
  return { createCtx, closeCtx, resumeCtx, setCtxState: (s: AudioContextState) => { ctxState = s; } };
};

const makeHarness = (overrides?: Partial<TalkMicDeps>) => {
  const order: string[] = [];
  let frameCb: ((f: Int16Array) => void) | undefined;
  let levelCb: ((l: number) => void) | undefined;
  const stop = vi.fn(() => { order.push('stop'); });
  const ctx = makeCtxMocks(order);
  const setSession = vi.fn((mode: 'play-and-record' | 'playback') => { order.push(`session:${mode}`); });
  const openMicFn = vi.fn(async (_ctx, onFrame, onLevel) => { order.push('openMic'); frameCb = onFrame; levelCb = onLevel; return { stop }; });
  return {
    deps: { createCtx: ctx.createCtx, setSession, openMic: openMicFn, ...overrides } as TalkMicDeps,
    order, stop, setSession, openMicFn, ...ctx,
    pushFrame: (f: Int16Array) => frameCb?.(f),
    pushLevel: (l: number) => levelCb?.(l),
  };
};

const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

const checkHoldIsolation = async () => {
  const h = makeHarness();
  const mic = openTalkMic(h.deps);
  await Promise.resolve();
  h.pushFrame(new Int16Array([1, 2, 3]));
  expect(mic.end()).toEqual({ frames: [], samples: 0 });
  const [a, b] = [new Int16Array([4, 5]), new Int16Array([6, 7])];
  mic.begin(); h.pushFrame(a); h.pushFrame(b);
  expect(mic.end()).toEqual({ frames: [a, b], samples: 4 });
  h.pushFrame(new Int16Array([8, 9]));
  expect(mic.end()).toEqual({ frames: [], samples: 0 });
  return { h, mic };
};

const checkFailureKinds = async () => {
  const deniedErr = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
  const micDenied = openTalkMic(makeHarness({ openMic: vi.fn(async () => { throw deniedErr; }) }).deps);
  const micFailed = openTalkMic(makeHarness({ openMic: vi.fn(async () => { throw new Error('boom'); }) }).deps);
  await flush();
  expect([micDenied.status(), micFailed.status()]).toEqual(['denied', 'failed']);
};

const checkDenialAndRetire = async () => {
  const h = makeHarness();
  h.openMicFn.mockRejectedValueOnce(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
  const mic = openTalkMic(h.deps);
  await flush();
  expect(mic.status()).toBe('denied');
  mic.reopen(); await flush();
  expect([h.createCtx.mock.calls.length, h.openMicFn.mock.calls.length, mic.status()]).toEqual([2, 2, 'ready']);
  mic.block(); mic.reopen(); mic.resume();
  expect([mic.status(), h.stop.mock.calls.length, mic.begin(), h.openMicFn.mock.calls.length]).toEqual(['closed', 1, false, 2]);
  mic.unblock(); mic.reopen(); await flush();
  expect([h.openMicFn.mock.calls.length, mic.status()]).toEqual([3, 'ready']);
  mic.retire(); mic.unblock(); mic.reopen(); mic.resume();
  expect([mic.status(), mic.begin(), h.openMicFn.mock.calls.length, h.stop.mock.calls.length]).toEqual(['closed', false, 3, 2]);
};

describe('talk-mic (T189 QUIET & SLEEP)', () => {
  it('opens AudioContext, play-and-record session, resume and mic in order, and resumes without creating a second context', { meta: { guards: ['R409.2'] } }, async () => {
    const h = makeHarness();
    const mic = openTalkMic(h.deps);
    expect([mic.status(), h.order]).toEqual(['opening', ['new AudioContext', 'session:play-and-record', 'ctx.resume', 'openMic']]);
    await Promise.resolve();
    expect([mic.status(), mic.audioState()]).toEqual(['ready', 'running']);
    h.setCtxState('suspended'); mic.resume(); mic.reopen();
    expect([h.resumeCtx.mock.calls.length, h.createCtx.mock.calls.length, h.openMicFn.mock.calls.length]).toEqual([2, 1, 1]);
  });

  it('drops all frames outside begin/end, returns only hold frames, stops tracks on close and restores session', { meta: { guards: ['R409.3'] } }, async () => {
    const { h, mic } = await checkHoldIsolation();
    mic.close();
    expect([mic.status(), mic.audioState()]).toEqual(['closed', 'closed']);
    expect([h.stop.mock.calls.length, h.closeCtx.mock.calls.length]).toEqual([1, 1]);
    expect(h.setSession).toHaveBeenLastCalledWith('playback');
    mic.close();
    expect(h.stop).toHaveBeenCalledTimes(1);
  });

  it('stops a late-resolving mic stream immediately after close and reports denied vs failed', async () => {
    const gate = deferred<{ stop: () => void }>();
    const lateStop = vi.fn();
    const mic = openTalkMic(makeHarness({ openMic: vi.fn(() => gate.promise) }).deps);
    mic.close(); gate.resolve({ stop: lateStop });
    await flush();
    expect([lateStop.mock.calls.length, mic.status()]).toEqual([1, 'closed']);
    await checkFailureKinds();
  });

  it('reopens after close, failed or denied, and notifies level listeners', async () => {
    const h = makeHarness();
    const mic = openTalkMic(h.deps);
    const levels: number[] = [];
    const off = mic.onLevel((l) => levels.push(l));
    await Promise.resolve();
    h.pushLevel(0.42); off(); h.pushLevel(0.8);
    expect(levels).toEqual([0.42]);
    mic.close(); mic.reopen();
    expect([h.createCtx.mock.calls.length, h.openMicFn.mock.calls.length, mic.status()]).toEqual([2, 2, 'opening']);
    await Promise.resolve();
    expect(mic.status()).toBe('ready');
  });

  it('reopens after permission denial and never reopens after retire', { meta: { guards: ['R410.2'] } }, checkDenialAndRetire);
});
