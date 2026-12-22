import { expect, it, vi } from 'vitest';
import { directSpeech } from './direct-speech';

it('R85 retries silence once, warns on a second timeout and cancels on playback or interruption', { meta: { guards: ['R85.1'] } }, () => {
  vi.useFakeTimers();
  try {
    const say = vi.fn();
    const warn = vi.fn();
    const speech = directSpeech(warn);
    speech.start(say);
    vi.advanceTimersByTime(3000);
    expect(say).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(10000);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(say).toHaveBeenCalledTimes(2);
    speech.start(say);
    speech.cancel();
    vi.advanceTimersByTime(10000);
    expect(say).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); }
});
