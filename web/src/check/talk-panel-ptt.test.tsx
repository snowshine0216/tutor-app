import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SILENCE_PROMPT_MS, type CheckTurn } from '@tutor/shared';
import { createCheckController } from './check-controller';
import { sendCheckEvent, startCheckTalk } from './check-api';
import { beginCheckMic } from './check-mic';
import { TalkPanel } from './TalkPanel';

const opening: CheckTurn = {
  kind: 'turn', step: 0, steps: 2, session: 'sess-ptt', ended: false, wait: false,
  question: '3 够减 8 吗？', lines: [{ text: '3 够减 8 吗？', language: 'zh' }],
};

const talkHook = vi.hoisted(() => ({
  pushToTalk: true,
  turn: undefined as CheckTurn | undefined,
  controller: { current: null as ReturnType<typeof createCheckController> | null },
}));

vi.mock('../tutor', () => ({ useTutor: () => ({ pushToTalk: talkHook.pushToTalk, say: vi.fn(), stopSpeech: vi.fn() }) }));
vi.mock('./check-api', () => ({ startCheckTalk: vi.fn(), sendCheckEvent: vi.fn(), leaveCheckTalk: vi.fn() }));
vi.mock('./check-mic', () => ({ beginCheckMic: vi.fn(() => ({ close: vi.fn(), connect: vi.fn() })), isReadEcho: () => false }));
vi.mock('./useCheckTalk', () => ({
  useCheckTalk: () => ({
    turn: talkHook.turn, busy: false, message: '', retry: false, messages: [], pushToTalk: talkHook.pushToTalk, controller: talkHook.controller,
  }),
}));

const makeRun = () => ({ say: vi.fn(), stopSpeech: vi.fn(), update: vi.fn(), answer: vi.fn(), written: vi.fn(), pushToTalk: true });

describe('TalkPanel & check-controller PTT mode (T176 CHECK)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { hidden: false });
    vi.mocked(startCheckTalk).mockResolvedValue(opening);
    vi.mocked(beginCheckMic).mockClear();
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

  it('pauses silence watchdog while PTT is busy and resumes remaining time cleanly', async () => {
    const run = makeRun();
    const talk = createCheckController({ checkId: 'c1', item: 0 }, run);
    talk.start(); await vi.advanceTimersByTimeAsync(0);
    run.say.mock.calls[0][1].onSettled();
    await vi.advanceTimersByTimeAsync(1_000);
    run.stopSpeech.mockClear(); talk.pauseSilence();
    expect(run.stopSpeech).toHaveBeenCalledOnce();
    Object.assign(document, { hidden: true }); talk.visibility();
    Object.assign(document, { hidden: false }); talk.visibility();
    await vi.advanceTimersByTimeAsync(SILENCE_PROMPT_MS * 2);
    expect(sendCheckEvent).not.toHaveBeenCalled();
    talk.resumeSilence();
    await vi.advanceTimersByTimeAsync(SILENCE_PROMPT_MS - 1_001);
    expect(sendCheckEvent).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(sendCheckEvent).toHaveBeenCalledExactlyOnceWith({ checkId: 'c1', item: 0 }, { type: 'silence', elapsedMs: SILENCE_PROMPT_MS }, 'sess-ptt', expect.any(AbortSignal));
    talk.leave();
  });

  it('arms silence watchdog after PTT interrupts active tutor speech and is cancelled (B2)', async () => {
    const run = makeRun();
    const talk = createCheckController({ checkId: 'c1', item: 0 }, run);
    talk.start(); await vi.advanceTimersByTimeAsync(0);
    run.stopSpeech.mockClear(); talk.pauseSilence();
    expect(run.stopSpeech).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(SILENCE_PROMPT_MS * 2);
    expect(sendCheckEvent).not.toHaveBeenCalled();
    talk.resumeSilence();
    await vi.advanceTimersByTimeAsync(SILENCE_PROMPT_MS - 1);
    expect(sendCheckEvent).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(sendCheckEvent).toHaveBeenCalledExactlyOnceWith({ checkId: 'c1', item: 0 }, { type: 'silence', elapsedMs: SILENCE_PROMPT_MS }, 'sess-ptt', expect.any(AbortSignal));
    talk.leave();
  });

  it('restart does not call beginCheckMic when pushToTalk is enabled', async () => {
    const run = { say: vi.fn(), stopSpeech: vi.fn(), update: vi.fn(), answer: vi.fn(), written: vi.fn(), pushToTalk: true };
    const talk = createCheckController({ checkId: 'c1', item: 0 }, run);
    talk.start();
    await vi.advanceTimersByTimeAsync(0);
    talk.restart();
    expect(beginCheckMic).not.toHaveBeenCalled();
    talk.leave();
  });

  it('renders 按住说话 alongside typing when pushToTalk is ON and hides it when OFF', () => {
    talkHook.turn = opening;
    talkHook.pushToTalk = true;
    const onHtml = renderToStaticMarkup(<TalkPanel target={{ checkId: 'c1', item: 0 }} callbacks={{ answer: vi.fn(), written: vi.fn() }} />);
    expect(onHtml).toContain('按住说话');
    expect(onHtml).toContain('你的回答');

    talkHook.pushToTalk = false;
    const offHtml = renderToStaticMarkup(<TalkPanel target={{ checkId: 'c1', item: 0 }} callbacks={{ answer: vi.fn(), written: vi.fn() }} />);
    expect(offHtml).not.toContain('ptt-btn');
    expect(offHtml).toContain('你的回答');
  });
});
