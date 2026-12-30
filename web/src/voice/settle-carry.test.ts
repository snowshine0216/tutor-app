import { expect, it, vi } from 'vitest';
import { makeReader } from './reader';
import { settleCarry } from './settle-carry';

const setup = () => {
  const ends: Array<() => void> = [];
  const read = makeReader({
    fetchStream: vi.fn(), createStreamPlayer: vi.fn(), prepareAudio: vi.fn(), play: vi.fn(),
    audioSession: { enter: vi.fn(), restore: vi.fn() },
    browser: (_text, _lang, _start, onEnd) => { ends.push(onEnd); return { stop: vi.fn() }; },
  });
  const carry = settleCarry();
  const say = (text: string, onSettled?: () => void) =>
    read(text, 'zh', 'browser', vi.fn(), vi.fn(), vi.fn(), carry(onSettled));
  return { say, stop: () => read('', 'zh', 'browser', vi.fn(), vi.fn()), finish: () => ends.at(-1)!() };
};

it('tells the talk its line is over only when the question read over it has ended', { meta: { guards: ['R404.41'] } }, () => {
  const { say, stop, finish } = setup();
  const settled = vi.fn();
  say('这些词你看一看，好吗？', settled);
  stop(); say('读题目');
  stop(); say('读选项');
  expect(settled).not.toHaveBeenCalled();
  finish();
  expect(settled).toHaveBeenCalledOnce();
  say('再读一遍'); finish();
  expect(settled).toHaveBeenCalledOnce();
});

it('forgets the cut line when the tutor says a newer one', { meta: { guards: ['R404.42'] } }, () => {
  const { say, finish } = setup();
  const older = vi.fn(), newer = vi.fn();
  say('旧的一句', older); say('新的一句', newer); finish();
  expect(newer).toHaveBeenCalledOnce();
  say('读题目'); finish();
  expect(older).not.toHaveBeenCalled();
});
