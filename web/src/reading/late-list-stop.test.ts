import { describe, expect, it, vi } from 'vitest';
import { createTalkController } from '../check/talk-controller';
import type { CheckTalkReply } from '@tutor/shared';
import type { CheckMic } from '../check/check-mic';

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

const makeTalk = (startReply: Promise<CheckTalkReply>) => {
  const mic: CheckMic = { close: vi.fn(), connect: vi.fn() };
  const say = vi.fn();
  const bind = vi.fn();
  const ports = {
    start: () => startReply, send: async () => ({ kind: 'ended' } as unknown as CheckTalkReply),
    leave: vi.fn(), bind, openMic: () => mic, preparing: '准备中', startWaitMs: 5000,
  };
  const talk = createTalkController(ports, { update: vi.fn(), answer: vi.fn(), written: vi.fn(), say, stopSpeech: vi.fn() });
  return { talk, mic, say, bind };
};

describe('late replies and starts after leaving a question', () => {
  it('never starts voice, speaks, or binds a mic from 帮我读懂 after leaving', { meta: { guards: ['R406.22'] } }, async () => {
    const startReply = deferred<CheckTalkReply>();
    const { talk, mic, say, bind } = makeTalk(startReply.promise);
    talk.start(mic);
    talk.leave();
    startReply.resolve({ kind: 'turn', session: 's1', turn: { step: 1, steps: 2, lines: [{ who: 'tutor', text: '嗨', language: 'zh' }], ended: false } } as unknown as CheckTalkReply);
    await Promise.resolve();
    await Promise.resolve();
    expect(mic.close).toHaveBeenCalled();
    expect(bind).not.toHaveBeenCalled();
    expect(say).not.toHaveBeenCalled();
  });
});
