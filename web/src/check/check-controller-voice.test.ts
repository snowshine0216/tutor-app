import { afterEach, expect, it, vi } from 'vitest';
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

const setup = async () => {
  vi.stubGlobal('document', { hidden: false });
  vi.mocked(startCheckTalk).mockResolvedValue(opening);
  const run = { say: vi.fn(), stopSpeech: vi.fn(), update: vi.fn(), answer: vi.fn(), written: vi.fn() };
  const close = vi.fn();
  let notify: (event: MicEvent) => void = () => {};
  const connect = vi.fn((_target, _session, handler: typeof notify) => { notify = handler; });
  const talk = createCheckController({ checkId: 'check', item: 1 }, run);
  talk.start({ close, connect });
  await vi.advanceTimersByTimeAsync(0);
  return { ...run, close, talk, emit: (event: MicEvent) => notify(event) };
};

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

const expectSilenceAfterDelay = async () => {
  await vi.advanceTimersByTimeAsync(SILENCE_PROMPT_MS - 1);
  expect(sendCheckEvent).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(sendCheckEvent).toHaveBeenCalledExactlyOnceWith(
    { checkId: 'check', item: 1 }, { type: 'silence', elapsedMs: SILENCE_PROMPT_MS }, 'session', expect.any(AbortSignal),
  );
};

it('stops reading and its silence timer on speech, drops echoes and asks again after failed recognition', { meta: { guards: ['R371.9'] } }, async () => {
  vi.useFakeTimers();
  const t = await setup();
  expect(t.say).toHaveBeenCalledWith(line, expect.anything());
  await vi.advanceTimersByTimeAsync(SILENCE_PROMPT_MS);
  expect(sendCheckEvent).not.toHaveBeenCalled();
  t.say.mock.calls[0][1].onSettled();
  t.stopSpeech.mockClear();
  t.emit({ type: 'speechStarted' });
  expect(t.stopSpeech).toHaveBeenCalledOnce();
  t.emit({ type: 'transcript', text: '你写的是六，三够减八吗' });
  t.emit({ type: 'speechStarted' });
  t.emit({ type: 'unheard' });
  await expectSilenceAfterDelay();
  expect(t.update).toHaveBeenCalledWith({ micMessage: '刚才没听清，请再说一次。' });
  t.talk.leave();
  expect(t.close).toHaveBeenCalledOnce();
});

it('asks again once after an echo and counts only visible time', { meta: { guards: ['R371.11'] } }, async () => {
  vi.useFakeTimers();
  const t = await setup();
  t.emit({ type: 'speechStarted' });
  Object.assign(document, { hidden: true });
  t.emit({ type: 'transcript', text: '你写的是六，三够减八吗' });
  await vi.advanceTimersByTimeAsync(SILENCE_PROMPT_MS);
  expect(sendCheckEvent).not.toHaveBeenCalled();
  Object.assign(document, { hidden: false });
  t.talk.visibility();
  await expectSilenceAfterDelay();
  t.talk.leave();
});
