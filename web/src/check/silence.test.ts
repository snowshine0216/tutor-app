import { expect, it, vi } from 'vitest';
import { silenceClock } from './silence';

const visibleSeconds = (clock: ReturnType<typeof silenceClock>, elapsed: ReturnType<typeof vi.fn>) => {
  clock.arm(true);
  vi.advanceTimersByTime(3000);
  clock.visible(false);
  vi.advanceTimersByTime(30_000);
  expect(elapsed).not.toHaveBeenCalled();
  clock.visible(true);
  vi.advanceTimersByTime(4999);
  expect(elapsed).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
};

it('counts eight visible seconds once and cancels on interaction', { meta: { guards: ['R371.4'] } }, () => {
  vi.useFakeTimers();
  try {
    const elapsed = vi.fn();
    const clock = silenceClock(elapsed, Date.now);
    visibleSeconds(clock, elapsed);
    vi.advanceTimersByTime(30_000);
    expect(elapsed).toHaveBeenCalledTimes(1);
    clock.arm(true);
    clock.cancel();
    vi.advanceTimersByTime(8000);
    expect(elapsed).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); }
});
