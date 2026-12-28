import { afterEach, expect, it, vi } from 'vitest';
import { fakeVoice } from './fake-provider';
import { recognition } from './recognition';

const setup = async () => {
  vi.useFakeTimers();
  const voice = fakeVoice();
  const frames: object[] = [];
  const link = recognition({
    provider: voice.provider, settings: { voice: 'test', speed: 0 }, send: m => frames.push(m),
    disconnect: vi.fn(), log: vi.fn(), usage: vi.fn(),
  });
  await vi.advanceTimersByTimeAsync(0);
  return { voice, frames, link };
};

afterEach(() => vi.useRealTimers());

it('retires the recognition socket after two minutes without speech even when the mic streams silence', { meta: { guards: ['R371.10'] } }, async () => {
  const { voice, frames, link } = await setup();
  await vi.advanceTimersByTimeAsync(110_000);
  voice.emit().speechStarted?.();
  await vi.advanceTimersByTimeAsync(119_999);
  link.audio(Buffer.alloc(640));
  expect(voice.closed()).toBe(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(voice.closed()).toBe(1);
  expect(frames).toEqual([{ type: 'ready' }, { type: 'speechStarted' }, { type: 'closed' }]);
  voice.emit().transcript?.('late', 'late-id');
  expect(frames).toHaveLength(3);
});
