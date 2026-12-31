import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPttDriver } from './ptt-driver';
import { PTT_HINTS, PTT_MAX_MS, type PttState } from './ptt-state';
import type { TalkMic, TalkMicStatus } from './talk-mic';

const makeMockMic = (initial: TalkMicStatus = 'ready', frames: Int16Array[] = []) => {
  let status: TalkMicStatus = initial;
  const listeners = new Set<(s: TalkMicStatus) => void>();
  const close = vi.fn(() => { status = 'closed'; });
  const reopen = vi.fn(() => { status = 'opening'; });
  const retire = vi.fn(() => { status = 'closed'; });
  const mic: TalkMic = {
    status: () => status, audioState: () => (status === 'closed' ? 'closed' : 'running'),
    begin: () => status !== 'closed', end: () => ({ frames, samples: frames.reduce((n, f) => n + f.length, 0) }),
    resume: vi.fn(), reopen, close, block: vi.fn(), unblock: vi.fn(), retire,
    onLevel: () => () => {}, onStatus: (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
  };
  return { mic, close, reopen, retire, emitStatus: (s: TalkMicStatus) => { status = s; listeners.forEach((cb) => cb(s)); } };
};

const makeDriver = (mic: TalkMic, fetchFn = vi.fn(async () => new Response('{"text":"你好"}', { status: 200 }))) => {
  let view!: PttState;
  const reportFn = vi.fn();
  const onText = vi.fn();
  const onStatus = vi.fn();
  const setElapsed = vi.fn();
  const driver = createPttDriver(
    { talkMic: mic, onText, onStatus },
    { setView: (n) => { view = typeof n === 'function' ? n(view) : n; }, setLevel: () => {}, setElapsed },
    { fetchFn: fetchFn as typeof fetch, reportFn },
  );
  return { driver, fetchFn, reportFn, onText, onStatus, setElapsed, view: () => view };
};

const decodeWavPcm = (base64: string): Int16Array => {
  const bytes = Buffer.from(base64, 'base64');
  return new Int16Array(bytes.buffer, bytes.byteOffset + 44, Math.floor((bytes.byteLength - 44) / 2));
};

const checkAllZeroAndQuiet = async () => {
  const m = makeMockMic('ready', [new Int16Array(8_960)]);
  const h = makeDriver(m.mic);
  h.driver.dispatch({ type: 'press', y: 300, now: 1_000 }); h.driver.dispatch({ type: 'release', now: 1_550 });
  await Promise.resolve();
  expect([h.fetchFn.mock.calls.length, h.view().hint, h.reportFn.mock.calls.length]).toEqual([0, PTT_HINTS.NO_SOUND, 1]);
  expect(h.reportFn.mock.calls[0]![0]).toMatchObject({ reason: 'no_sound', samples: 8_960 });
  expect([m.close.mock.calls.length, m.reopen.mock.calls.length]).toEqual([1, 1]);
  const quiet = new Int16Array(8_960); quiet[100] = 1;
  const h2 = makeDriver(makeMockMic('ready', [quiet]).mic);
  h2.driver.dispatch({ type: 'press', y: 300, now: 2_000 }); h2.driver.dispatch({ type: 'release', now: 2_550 });
  await Promise.resolve(); await Promise.resolve();
  expect([h2.fetchFn.mock.calls.length, h2.reportFn.mock.calls.length]).toEqual([1, 0]);
};

const checkUnifiedClock = async () => {
  vi.useFakeTimers(); vi.setSystemTime(10_000);
  const m = makeMockMic('opening', [Int16Array.from({ length: 8_000 }, () => 1_000)]);
  const h = makeDriver(m.mic);
  h.driver.dispatch({ type: 'press', y: 300, now: 10_000 });
  await vi.advanceTimersByTimeAsync(3_500); m.emitStatus('ready');
  await vi.advanceTimersByTimeAsync(PTT_MAX_MS - 3_600);
  expect(h.view().phase).toBe('recording');
  vi.advanceTimersByTime(100);
  expect([h.view().phase, h.fetchFn.mock.calls.length]).toEqual(['transcribing', 1]);
  await vi.advanceTimersByTimeAsync(0);
  expect([h.view().phase, h.onText.mock.calls.at(-1)]).toEqual(['idle', ['你好']]);
};

describe('ptt-driver (T189 F1, F2, F5 & surviving-fault tests)', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('encodes recorded non-zero samples into the uploaded WAV (all zeros must fail)', { meta: { guards: ['R410.4'] } }, async () => {
    const sample = Int16Array.from({ length: 8_000 }, (_, i) => (i % 2 === 0 ? 12_000 : -12_000));
    const m = makeMockMic('ready', [sample]);
    const h = makeDriver(m.mic);
    h.driver.dispatch({ type: 'press', y: 300, now: 1_000 });
    h.driver.dispatch({ type: 'release', now: 1_600 });
    await Promise.resolve(); await Promise.resolve();
    expect(h.fetchFn).toHaveBeenCalledTimes(1);
    const body = JSON.parse((h.fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body as string) as { audio: string };
    const pcm = decodeWavPcm(body.audio);
    expect(pcm.length).toBe(8_000);
    expect(pcm[0]).toBe(12_000);
    expect(pcm.some((v) => v !== 0)).toBe(true);
  });

  it('does not send a cancelled long hold at the driver/hook boundary', async () => {
    const sample = Int16Array.from({ length: 8_000 }, () => 5_000);
    const m = makeMockMic('ready', [sample]);
    const h = makeDriver(m.mic);
    h.driver.dispatch({ type: 'press', y: 300, now: 1_000 });
    h.driver.dispatch({ type: 'move', y: 200 });
    h.driver.dispatch({ type: 'release', now: 2_000 });
    await Promise.resolve();
    expect(h.fetchFn).not.toHaveBeenCalled();
    expect(h.onText).not.toHaveBeenCalled();
  });

  it('F1: treats an all-zero hold as no_sound, reports once, and reopens; keeps quiet real sound', { meta: { guards: ['R410.5'] } }, checkAllZeroAndQuiet);

  it('F2: second hold in a row while permission is still pending shows MIC_DENIED instead of MIC_OPENING', () => {
    const h = makeDriver(makeMockMic('opening').mic);
    h.driver.dispatch({ type: 'press', y: 300, now: 0 });
    h.driver.dispatch({ type: 'release', now: 560 });
    expect(h.view().hint).toBe(PTT_HINTS.MIC_OPENING);
    h.driver.dispatch({ type: 'press', y: 300, now: 1_000 });
    h.driver.dispatch({ type: 'release', now: 1_560 });
    expect([h.view().hint, h.onStatus.mock.calls.at(-1)]).toEqual([PTT_HINTS.MIC_DENIED, [PTT_HINTS.MIC_DENIED]]);
  });

  it('F5: countdown and auto-stop both count 60 s from the press even when mic opening is delayed 3.5 s', checkUnifiedClock);

  it('updates elapsed display from press time while recording', async () => {
    vi.useFakeTimers(); vi.setSystemTime(10_000);
    const m = makeMockMic('opening', [Int16Array.from({ length: 8_000 }, () => 1_000)]);
    const h = makeDriver(m.mic);
    h.driver.dispatch({ type: 'press', y: 300, now: 10_000 });
    await vi.advanceTimersByTimeAsync(3_500); m.emitStatus('ready');
    await vi.advanceTimersByTimeAsync(51_500);
    expect(h.setElapsed).toHaveBeenLastCalledWith(55_000);
  });

  it('blur aborts a recording hold but ignores opening', { meta: { guards: ['R409.10'] } }, () => {
    const openingMic = makeMockMic('opening');
    const hOpen = makeDriver(openingMic.mic);
    hOpen.driver.dispatch({ type: 'press', y: 300, now: 1_000 });
    expect(hOpen.view().phase).toBe('opening');
    hOpen.driver.blur();
    expect(hOpen.view().phase).toBe('opening');

    const readyMic = makeMockMic('ready', [Int16Array.from({ length: 8_000 }, () => 2_000)]);
    const hRec = makeDriver(readyMic.mic);
    hRec.driver.dispatch({ type: 'press', y: 300, now: 1_000 });
    expect(hRec.view().phase).toBe('recording');
    hRec.driver.blur();
    expect(hRec.view().phase).toBe('idle');
    expect(hRec.fetchFn).not.toHaveBeenCalled();
  });
});
