import { afterEach, expect, it, vi } from 'vitest';
import type { createCheckController } from './check-controller';
import { listen } from './useCheckTalk';

afterEach(() => vi.unstubAllGlobals());

const target = () => {
  const handlers = new Map<string, () => void>();
  return {
    handlers,
    addEventListener: (type: string, fn: () => void) => handlers.set(type, fn),
    removeEventListener: (type: string) => handlers.delete(type),
  };
};

it('a touch or scroll on the page does not cut her tutor off, and leaving the page still ends the talk', { meta: { guards: ['R371.37'] } }, () => {
  const [doc, win] = [target(), target()];
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  const talk = { visibility: vi.fn(), interrupt: vi.fn(), leave: vi.fn() };
  const stop = listen(talk as unknown as ReturnType<typeof createCheckController>);
  ['pointerdown', 'touchstart', 'scroll'].forEach(type => [doc, win].forEach(t => t.handlers.get(type)?.()));
  expect(talk.interrupt).not.toHaveBeenCalled();
  win.handlers.get('pagehide')?.();
  expect(talk.leave).toHaveBeenCalledTimes(1);
  stop();
  expect([doc.handlers.size, win.handlers.size]).toEqual([0, 0]);
});
