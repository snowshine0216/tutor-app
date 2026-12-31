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
  expect(frames).toEqual([{ type: 'ready' }, { type: 'speechStarted' }, { type: 'speechEnded' }, { type: 'closed' }]);
  voice.emit().transcript?.('late', 'late-id');
  expect(frames).toHaveLength(4);
});

it('tells the page that speech ended when no new transcript follows it', { meta: { guards: ['R371.27'] } }, async () => {
  const { voice, frames } = await setup();
  const on = voice.emit();
  const finish = (text: string, id?: string) => { if (id) on.transcript?.(text, id); on.userText?.(text, true); };
  on.speechStarted?.(); finish('7 比较大。', 'a');
  on.speechStarted?.(); finish('7 比较大。', 'a'); // the provider repeats a finished reply
  on.speechStarted?.(); finish('嗯'); // a reply without an id
  expect(frames.slice(1)).toEqual([
    { type: 'speechStarted' }, { type: 'transcript', text: '7 比较大。' },
    { type: 'speechStarted' }, { type: 'speechEnded' },
    { type: 'speechStarted' }, { type: 'speechEnded' },
  ]);
});

it('ends speech after four seconds without a new word, and still passes on a late reply', { meta: { guards: ['R371.28'] } }, async () => {
  const { voice, frames } = await setup();
  const on = voice.emit();
  on.speechStarted?.();
  await vi.advanceTimersByTimeAsync(3_000);
  on.userText?.('我觉得', false);
  await vi.advanceTimersByTimeAsync(3_999);
  expect(frames).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(frames.at(-1)).toEqual({ type: 'speechEnded' });
  on.transcript?.('我觉得是 7', 'late');
  await vi.advanceTimersByTimeAsync(10_000);
  expect(frames.slice(3)).toEqual([{ type: 'transcript', text: '我觉得是 7' }]);
});

const setupWith = async (extra: Partial<Parameters<typeof recognition>[0]>) => {
  vi.useFakeTimers();
  const voice = fakeVoice();
  const link = recognition({
    provider: voice.provider, settings: { voice: 'test', speed: 0 }, send: vi.fn(),
    disconnect: vi.fn(), log: vi.fn(), usage: vi.fn(), ...extra,
  });
  await vi.advanceTimersByTimeAsync(0);
  return { voice, link };
};

it('invokes onTranscript once for valid final transcripts and onClose once on close', async () => {
  const onTranscript = vi.fn();
  const onClose = vi.fn();
  const { voice, link } = await setupWith({ onTranscript, onClose });
  const on = voice.emit();
  on.userText?.('不', false);
  on.transcript?.('  不够  ', 'u1');
  on.transcript?.('不够', 'u1');
  on.transcript?.('   ', 'u2');
  on.transcript?.('a'.repeat(501), 'u3');
  expect(onTranscript.mock.calls).toEqual([['不够']]);
  link.close();
  link.close();
  expect(onClose).toHaveBeenCalledTimes(1);
});
