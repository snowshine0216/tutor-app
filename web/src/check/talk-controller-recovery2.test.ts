import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckTurn } from '@tutor/shared';
import { createCheckController } from './check-controller';
import { leaveCheckTalk, sendCheckEvent, startCheckTalk } from './check-api';
import { openTalkMic, type TalkMicDeps } from '../voice/talk-mic';
import { reopenMicOnAction } from './talk-call';

vi.mock('./check-api', () => ({ startCheckTalk: vi.fn(), sendCheckEvent: vi.fn(), leaveCheckTalk: vi.fn() }));

const opening: CheckTurn = {
  kind: 'turn', step: 0, steps: 2, session: 'sess-b23', ended: false, wait: false,
  question: '3 够减 8 吗？', lines: [{ text: '3 够减 8 吗？', language: 'zh' }],
};

const makeLiveMic = () => {
  const tracks: { live: boolean }[] = [];
  const deps: TalkMicDeps = {
    createCtx: () => ({ state: 'running', resume: async () => {}, close: async () => {} } as unknown as AudioContext),
    setSession: () => {},
    openMic: async () => { const t = { live: true }; tracks.push(t); return { stop: () => { t.live = false; }, setHold: () => {} }; },
  };
  return { talkMic: openTalkMic(deps), liveCount: () => tracks.filter((t) => t.live).length, totalTracks: () => tracks.length };
};

const setupPtt = async (initialPtt = true) => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { hidden: false });
  vi.mocked(startCheckTalk).mockResolvedValue(opening);
  let ptt = initialPtt;
  const run = {
    get pushToTalk() { return ptt; },
    say: vi.fn(), stopSpeech: vi.fn(), update: vi.fn(), answer: vi.fn(), written: vi.fn(),
  };
  const talk = createCheckController({ checkId: 'c1', item: 0 }, run);
  const mic = makeLiveMic();
  talk.setTalkMic(mic.talkMic);
  talk.start(undefined, true);
  await vi.advanceTimersByTimeAsync(0);
  return { talk, mic, setPtt: (v: boolean) => { ptt = v; } };
};

const makeHandsFreeMic = () => {
  const close = vi.fn();
  const connect = vi.fn();
  return { close, connect };
};

beforeEach(() => {
  vi.mocked(startCheckTalk).mockReset();
  vi.mocked(sendCheckEvent).mockReset();
  vi.mocked(leaveCheckTalk).mockReset();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('B2/B3/F2/F3 talk recovery & mic lifecycle (T189 review2)', () => {
  it('B2: failed 再试一次 after failed 看答案 retires talkMic and leaves no session', { meta: { guards: ['R409.6'] } }, async () => {
    const { talk, mic } = await setupPtt();
    expect(mic.liveCount()).toBe(1);
    vi.mocked(sendCheckEvent).mockRejectedValueOnce(new Error('HTTP 500'));
    talk.send({ type: 'reveal_answer', via: 'tap' });
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(startCheckTalk).mockRejectedValueOnce(new Error('HTTP 500'));
    talk.restart();
    await vi.advanceTimersByTimeAsync(0);
    mic.talkMic.reopen();
    expect([mic.liveCount(), mic.talkMic.begin()]).toEqual([0, false]);
    talk.leave();
    expect(leaveCheckTalk).not.toHaveBeenCalled();
  });

  it('B2: failed 再试一次 in hands-free mode closes mic and leaves no session, and same-session restart does not leave', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { hidden: false });
    vi.mocked(startCheckTalk).mockResolvedValue(opening);
    const run = { say: vi.fn(), stopSpeech: vi.fn(), update: vi.fn(), answer: vi.fn(), written: vi.fn() };
    const talk = createCheckController({ checkId: 'c1', item: 0 }, run);
    const hm1 = makeHandsFreeMic();
    talk.start(hm1);
    await vi.advanceTimersByTimeAsync(0);
    talk.restart();
    await vi.advanceTimersByTimeAsync(0);
    expect(leaveCheckTalk).not.toHaveBeenCalled();
    vi.mocked(startCheckTalk).mockRejectedValueOnce(new Error('HTTP 500'));
    talk.restart();
    await vi.advanceTimersByTimeAsync(0);
    expect(hm1.close).toHaveBeenCalledTimes(1);
    talk.leave();
    expect(leaveCheckTalk).not.toHaveBeenCalled();
  });

  it('B3: failed 看答案 blocks during flight, unblocks on failure so next hold works, and retires on success', { meta: { guards: ['R409.7'] } }, async () => {
    const { talk, mic } = await setupPtt();
    let rejectReveal!: (err: Error) => void;
    vi.mocked(sendCheckEvent).mockImplementationOnce(() => new Promise((_, rej) => { rejectReveal = rej; }));
    talk.send({ type: 'reveal_answer', via: 'tap' });
    expect([mic.liveCount(), mic.talkMic.begin()]).toEqual([0, false]);
    rejectReveal(new Error('HTTP 500'));
    await vi.advanceTimersByTimeAsync(0);
    mic.talkMic.reopen();
    await vi.advanceTimersByTimeAsync(0);
    expect([mic.liveCount(), mic.talkMic.begin()]).toEqual([1, true]);
    mic.talkMic.end();
    vi.mocked(sendCheckEvent).mockResolvedValueOnce({ kind: 'revealed', answer: '5' });
    talk.send({ type: 'reveal_answer', via: 'tap' });
    await vi.advanceTimersByTimeAsync(0);
    mic.talkMic.reopen();
    expect([mic.liveCount(), mic.talkMic.begin()]).toEqual([0, false]);
  });

  it('F2: reopenMicOnAction skips 结束, 再试一次 and 再讲一次 buttons', () => {
    vi.stubGlobal('document', { hidden: false });
    const mic = { status: () => 'closed', resume: vi.fn(), reopen: vi.fn() };
    for (const label of ['结束', '再试一次', '再讲一次']) {
      reopenMicOnAction(true, mic, { closest: () => ({ textContent: ` ${label} ` }) } as unknown as EventTarget);
    }
    expect(mic.reopen).not.toHaveBeenCalled();
    reopenMicOnAction(true, mic, null);
    expect(mic.reopen).toHaveBeenCalledTimes(1);
  });

  it('F3: userAction and restart read current pushToTalk value instead of mount-time value', { meta: { guards: ['R409.9'] } }, async () => {
    const { talk, mic, setPtt } = await setupPtt(true);
    setPtt(false);
    mic.talkMic.close();
    talk.userAction(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(mic.liveCount()).toBe(0);
    talk.restart();
    await vi.advanceTimersByTimeAsync(0);
    expect(mic.liveCount()).toBe(0);
  });
});
