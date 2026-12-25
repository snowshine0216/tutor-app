import { describe, it, expect, vi, afterEach } from 'vitest';
import { createSpeakHub } from './speak-stream';
import { fakeVoice, FAKE_USAGE, type FakeTurn } from './fake-provider';
import { pcmFromWav } from './wav';

const input = { text: '你好呀', voice: 'v1', speed: 0 };
const waitFor = async (ok: () => boolean) => {
  for (let i = 0; i < 100 && !ok(); i += 1) await new Promise((r) => setTimeout(r, 5));
  expect(ok()).toBe(true);
};

afterEach(() => { vi.useRealTimers(); });

describe('speak-stream hub (START, LONG, ONCE, FAIL, STOP)', () => {
  it('START: delivers first audio before the clip finishes and caches once done', { meta: { guards: ['R298.1'] } }, async () => {
    let turn: FakeTurn | null = null;
    const f = fakeVoice({ pace: (t) => { turn = t; t.started(); t.audio(Buffer.alloc(480, 1)); } });
    const cached: Buffer[] = [];
    const hub = createSpeakHub();
    const got: Buffer[] = [];
    let ended = false;
    const sub = hub.subscribe(input, f.provider, { onCache: (_i, w) => cached.push(w), onUsage: () => undefined });
    sub.onChunk((c) => got.push(c));
    sub.onEnd(() => { ended = true; });
    await waitFor(() => got.length === 1);
    expect([ended, cached.length]).toEqual([false, 0]);
    turn!.audio(Buffer.alloc(480, 2));
    turn!.done();
    await waitFor(() => ended);
    expect(pcmFromWav(cached[0]).pcm.length).toBe(960);
  });

  it('LONG: a clip longer than 20 s completes while audio arrives, and silence times out', { meta: { guards: ['R298.2'] } }, async () => {
    vi.useFakeTimers();
    let turn: FakeTurn | null = null;
    const f = fakeVoice({ pace: (t) => { turn = t; } });
    const hub = createSpeakHub({ limits: { firstAudioMs: 15_000, idleAudioMs: 10_000, maxTotalMs: 300_000 } });
    const got: Buffer[] = [];
    let ended = false;
    const sub = hub.subscribe(input, f.provider, { onCache: () => undefined, onUsage: () => undefined });
    sub.onChunk((c) => got.push(c));
    sub.onEnd(() => { ended = true; });
    await vi.advanceTimersByTimeAsync(14_000);
    turn!.audio(Buffer.alloc(100, 1));
    await vi.advanceTimersByTimeAsync(8_000);
    turn!.audio(Buffer.alloc(100, 2));
    await vi.advanceTimersByTimeAsync(8_000);
    turn!.done();
    expect([ended, got.length]).toEqual([true, 2]);
  });

  it('LONG: times out when first audio never arrives', async () => {
    vi.useFakeTimers();
    const f = fakeVoice({ silent: true });
    const hub = createSpeakHub({ limits: { firstAudioMs: 15_000, idleAudioMs: 10_000, maxTotalMs: 300_000 } });
    let err: Error | null = null;
    const sub = hub.subscribe(input, f.provider, { onCache: () => undefined, onUsage: () => undefined });
    sub.onError((e) => { err = e; });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(err).not.toBeNull();
    expect(err!.message).toMatch(/first audio|timed out/);
    expect(hub.activeCount()).toBe(0);
  });

  it('LONG: times out on mid-clip silence and never caches the incomplete clip', async () => {
    vi.useFakeTimers();
    let turn: FakeTurn | null = null;
    const f = fakeVoice({ pace: (t) => { turn = t; t.audio(Buffer.alloc(100, 1)); } });
    const cached: Buffer[] = [];
    const hub = createSpeakHub({ limits: { firstAudioMs: 15_000, idleAudioMs: 10_000, maxTotalMs: 300_000 } });
    let err: Error | null = null;
    const sub = hub.subscribe(input, f.provider, { onCache: (_i, w) => cached.push(w), onUsage: () => undefined });
    sub.onError((e) => { err = e; });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect([Boolean(err), cached.length, hub.activeCount()]).toEqual([true, 0, 0]);
    turn!.done();
    expect(cached).toHaveLength(0);
  });

  it('ONCE: second request joins in progress from start; usage and cache run once', async () => {
    let turn: FakeTurn | null = null;
    const f = fakeVoice({ pace: (t) => { turn = t; t.audio(Buffer.alloc(10, 1)); } });
    const cached: Buffer[] = []; const usages: unknown[] = []; const a: Buffer[] = []; const b: Buffer[] = [];
    const hooks = { onCache: (_i: typeof input, w: Buffer) => cached.push(w), onUsage: (u: unknown) => usages.push(u) };
    const hub = createSpeakHub();
    hub.subscribe(input, f.provider, hooks).onChunk((c) => a.push(c));
    await waitFor(() => a.length === 1);
    hub.subscribe(input, f.provider, hooks).onChunk((c) => b.push(c));
    turn!.audio(Buffer.alloc(10, 2)); turn!.done(); turn!.usage(FAKE_USAGE); turn!.usage(FAKE_USAGE);
    await waitFor(() => hub.activeCount() === 0);
    expect([f.said.length, Buffer.concat(a).length, Buffer.concat(b).length]).toEqual([1, 20, 20]);
    expect([cached.length, usages.length]).toEqual([1, 1]);
  });

  it('ONCE: leaving reader does not stop producer; cache and usage still run once', async () => {
    let turn: FakeTurn | null = null;
    const f = fakeVoice({ pace: (t) => { turn = t; t.audio(Buffer.alloc(10, 1)); } });
    const cached: Buffer[] = [];
    const usages: unknown[] = [];
    const hub = createSpeakHub();
    const sub = hub.subscribe(input, f.provider, { onCache: (_i, w) => cached.push(w), onUsage: (u) => usages.push(u) });
    await waitFor(() => Boolean(turn));
    sub.unsubscribe();
    turn!.audio(Buffer.alloc(10, 2));
    turn!.done();
    turn!.usage(FAKE_USAGE);
    await waitFor(() => hub.activeCount() === 0);
    expect(f.closed()).toBe(1);
    expect([cached.length, usages.length]).toEqual([1, 1]);
  });

  it('FAIL: open failure with no listeners emits no unhandled rejection and clears active', async () => {
    const hub = createSpeakHub();
    const sub = hub.subscribe(input, fakeVoice({ fail: 'boom' }).provider, { onCache: () => undefined, onUsage: () => undefined });
    sub.unsubscribe();
    await waitFor(() => hub.activeCount() === 0);
    expect(hub.activeCount()).toBe(0);
  });

  it('STOP: shutdown fails active clips immediately without caching or waiting for usage', async () => {
    let turn: FakeTurn | null = null;
    const f = fakeVoice({ pace: (t) => { turn = t; t.audio(Buffer.alloc(10, 1)); } });
    const cached: Buffer[] = [];
    const hub = createSpeakHub();
    let err: Error | null = null;
    const sub = hub.subscribe(input, f.provider, { onCache: (_i, w) => cached.push(w), onUsage: () => undefined });
    sub.onError((e) => { err = e; });
    await waitFor(() => Boolean(turn));
    hub.shutdown();
    expect([Boolean(err), cached.length, hub.activeCount()]).toEqual([true, 0, 0]);
  });
});
