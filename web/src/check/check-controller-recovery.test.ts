// Faults an independent review found after the family voice trial: a cut-off line, a live mic, an answer left on show.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SILENCE_PROMPT_MS, type CheckTurn } from '@tutor/shared';
import { createCheckController } from './check-controller';
import type { MicEvent } from './check-mic';
import { sendCheckEvent, startCheckTalk } from './check-api';

vi.mock('./check-api', () => ({ startCheckTalk: vi.fn(), sendCheckEvent: vi.fn(), leaveCheckTalk: vi.fn() }));

const line = '你写的是 6，3 够减 8 吗？';
const opening: CheckTurn = {
  kind: 'turn', step: 0, steps: 2, session: 'session', ended: false, wait: false,
  question: '3 够减 8 吗？', lines: [{ text: line, language: 'zh' }],
};

const setup = () => {
  const run = { say: vi.fn(), stopSpeech: vi.fn(), update: vi.fn(), answer: vi.fn(), written: vi.fn() };
  const close = vi.fn();
  let notify: (event: MicEvent) => void = () => {};
  const connect = vi.fn((_target, _session, handler: typeof notify) => { notify = handler; });
  const talk = createCheckController({ checkId: 'check', item: 1 }, run);
  talk.start({ close, connect });
  return { ...run, close, talk, emit: (event: MicEvent) => notify(event) };
};
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { hidden: false });
  vi.mocked(startCheckTalk).mockResolvedValue(opening);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it('says a line again once when a sound cut it off and no reply followed, then waits for her', { meta: { guards: ['R371.29'] } }, async () => {
  const t = setup();
  await settle();
  t.emit({ type: 'speechStarted' });
  t.emit({ type: 'speechEnded' });
  expect(t.say.mock.calls.map(([text]) => text)).toEqual([line, line]);
  t.emit({ type: 'speechStarted' });
  t.emit({ type: 'speechEnded' });
  expect(t.say).toHaveBeenCalledTimes(2); // a noisy room must not make her repeat herself for ever
  await vi.advanceTimersByTimeAsync(SILENCE_PROMPT_MS);
  expect(sendCheckEvent).toHaveBeenCalledOnce();
  t.talk.leave();
});

it('does not repeat a line that was heard to the end, that she answered, or that the mic only echoed', { meta: { guards: ['R371.30'] } }, async () => {
  const saidAfter = async (heardAll: boolean, ...events: MicEvent[]) => {
    const t = setup();
    await settle();
    if (heardAll) t.say.mock.calls[0][1].onSettled();
    [{ type: 'speechStarted' } as MicEvent, ...events].forEach(t.emit);
    t.talk.leave();
    return t.say.mock.calls.length;
  };
  vi.mocked(sendCheckEvent).mockReturnValue(new Promise(() => {}));
  expect(await saidAfter(true, { type: 'speechEnded' })).toBe(1);
  expect(await saidAfter(false, { type: 'transcript', text: line })).toBe(1);
  expect(await saidAfter(false, { type: 'transcript', text: '不够' }, { type: 'speechEnded' })).toBe(1);
});

it('says the held line when the voice link closes', { meta: { guards: ['R371.31'] } }, async () => {
  const t = setup();
  await settle();
  t.emit({ type: 'speechStarted' });
  t.emit({ type: 'closed' });
  expect(t.say).toHaveBeenCalledTimes(2);
  t.talk.leave();
});

it('turns the microphone off when the talk cannot start', { meta: { guards: ['R371.32'] } }, async () => {
  vi.mocked(startCheckTalk).mockRejectedValue(new Error('offline'));
  const t = setup();
  await settle();
  expect(t.close).toHaveBeenCalledOnce();
  expect(t.update).toHaveBeenCalledWith({ message: '刚才没连上。再试一次吧。', retry: true });
});

it('hides a revealed answer when the talk starts again, and offers a new start after 结束 during 备课', { meta: { guards: ['R371.33'] } }, async () => {
  vi.mocked(startCheckTalk).mockReturnValue(new Promise(() => {}));
  const t = setup();
  expect(t.answer).toHaveBeenCalledExactlyOnceWith('');
  t.talk.send({ type: 'stop' });
  expect(t.update).toHaveBeenCalledWith(expect.objectContaining({ busy: false, retry: true, message: '好呀，我们先讲到这里。' }));
});
