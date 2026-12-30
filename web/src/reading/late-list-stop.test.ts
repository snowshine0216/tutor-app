import { afterEach, describe, expect, it, vi } from 'vitest';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EMPTY } from '../talk/captions';
import { afterQuestion } from './auto-conversation';
import { createGate } from './listen-gate';
import { createTalkController } from '../check/talk-controller';
import type { CheckTalkReply } from '@tutor/shared';
import type { CheckMic } from '../check/check-mic';

const state = vi.hoisted(() => ({ values: new Map<number, unknown>(), index: 0, submitting: { current: false } }));
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useRef: () => state.submitting,
  useContext: () => null,
  useCallback: (fn: unknown) => fn,
  useState: (initial: unknown) => {
    const index = state.index++;
    const current = state.values.has(index) ? state.values.get(index) : initial;
    return [current, (next: unknown) => {
      const prev = state.values.has(index) ? state.values.get(index) : initial;
      state.values.set(index, typeof next === 'function' ? (next as (p: unknown) => unknown)(prev) : next);
    }];
  },
}));
vi.mock('../tutor', () => ({ useTutor: () => ({ tutorName: '喵老师', speech: { key: '', state: 'idle' }, say: vi.fn(), stopSpeech: vi.fn() }) }));

import { FollowUp } from './FollowUp';

type Control = {
  children?: ReactNode; type?: string;
  onChange: (e: { target: { value: string } }) => void;
  onSubmit: (e: { preventDefault: () => void }) => void;
};
const controls = (node: ReactNode): ReactElement<Control>[] => Children.toArray(node).flatMap((child) =>
  isValidElement<Control>(child) ? [child, ...controls(child.props.children)] : []);

const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

const makeFollowUp = () => {
  let place = 1;
  const moves: number[] = [];
  const onNext = (n: number, askedAt?: number) => { if (askedAt === undefined || askedAt === place) moves.push(n); };
  const chat = { phase: 'idle', captions: EMPTY, error: '', voiceStarts: 0, start: vi.fn() } as unknown as Parameters<typeof FollowUp>[0]['chat'];
  const render = () => { state.index = 0; return FollowUp({ id: 'L1', n: 1, order: [1, 2], chat, onNext, getPlace: () => place }); };
  const ask = (text: string) => {
    const pending = deferred<Response>();
    vi.stubGlobal('fetch', vi.fn(() => pending.promise));
    controls(render()).find((el) => el.type === 'input')!.props.onChange({ target: { value: text } });
    controls(render()).find((el) => el.type === 'form')!.props.onSubmit({ preventDefault: vi.fn() });
    return pending;
  };
  return { moves, leave: () => { place += 1; }, ask, html: () => renderToStaticMarkup(render()) };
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

const checkGateStopsAfterCancel = (settled: boolean) => {
  let starts = 0;
  const gate = createGate(settled);
  const done = afterQuestion(1, true, () => ({ question: 1, enabled: true, idle: true, start: () => { starts += 1; } }), gate)!;
  if (settled) { gate.cancel(); done(); } else { done(); gate.cancel(); gate.set(true); }
  return starts;
};

afterEach(() => { state.values.clear(); vi.unstubAllGlobals(); });

describe('late replies and starts after leaving a question', () => {
  it('shows the text reply in 读题追问 even when a late move is refused, and moves when still at the same place', { meta: { guards: ['R406.21'] } }, async () => {
    const fu = makeFollowUp();
    const late = fu.ask('下一题');
    fu.leave();
    late.resolve(new Response(JSON.stringify({ reply: '好的，我们看下一题。', nextN: 2 }), { status: 200 }));
    await expect.poll(fu.html).toContain('好的，我们看下一题。');
    expect(fu.moves).toEqual([]);

    const stay = fu.ask('下一题');
    stay.resolve(new Response(JSON.stringify({ reply: '马上就到第 2 题。', nextN: 2 }), { status: 200 }));
    await expect.poll(fu.html).toContain('马上就到第 2 题。');
    expect(fu.moves).toEqual([2]);
  });

  it('never starts voice, speaks, or binds a mic from late hand-over, held start, or 帮我读懂 after leaving', { meta: { guards: ['R406.22'] } }, async () => {
    expect([checkGateStopsAfterCancel(true), checkGateStopsAfterCancel(false)]).toEqual([0, 0]);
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
