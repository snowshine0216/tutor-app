import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckTurn } from '@tutor/shared';
import { createCheckController } from './check-controller';
import { sendCheckEvent, startCheckTalk } from './check-api';
import { checkReproA, checkReproB, checkReproC, checkUserActionReopen } from './talk-mic-lifecycle.helpers';
import type { TalkView } from './talk-controller';

vi.mock('./check-api', () => ({ startCheckTalk: vi.fn(), sendCheckEvent: vi.fn(), leaveCheckTalk: vi.fn() }));

const opening: CheckTurn = {
  kind: 'turn', step: 0, steps: 2, session: 'sess-ptt', ended: false, wait: false,
  question: '3 够减 8 吗？', lines: [{ text: '3 够减 8 吗？', language: 'zh' }],
};
const reply1: CheckTurn = { ...opening, step: 1, question: '13 减 8 等于几？', lines: [{ text: '13 减 8 等于几？', language: 'zh' }] };
const reply2: CheckTurn = { ...opening, step: 1, question: '再想想', lines: [{ text: '再想想', language: 'zh' }] };

const lastView = (update: ReturnType<typeof vi.fn>): TalkView =>
  update.mock.calls.reduce((view, [patch]) => ({ ...view, ...patch }), { message: '', busy: true, retry: false, messages: [] });

const hasChildText = (t: Awaited<ReturnType<typeof setup>>, text: string) =>
  t.view().messages?.filter((m) => m.who === 'child' && m.text === text) ?? [];

const setup = async () => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { hidden: false });
  vi.mocked(startCheckTalk).mockResolvedValue(opening);
  const run = { say: vi.fn(), stopSpeech: vi.fn(), update: vi.fn(), answer: vi.fn(), written: vi.fn(), pushToTalk: true };
  const talk = createCheckController({ checkId: 'c1', item: 0 }, run);
  talk.start();
  await vi.advanceTimersByTimeAsync(0);
  run.say.mockClear();
  return { ...run, talk, view: () => lastView(run.update) };
};

const makeStubMic = () => ({
  close: vi.fn(), retire: vi.fn(), block: vi.fn(), unblock: vi.fn(), reopen: vi.fn(),
  status: () => 'ready' as const, audioState: () => 'running' as const,
  begin: () => true, end: () => ({ frames: [], samples: 0 }), resume: vi.fn(),
  onLevel: () => () => {}, onStatus: () => () => {},
});

const checkPttBubble = async () => {
  const t = await setup();
  vi.mocked(sendCheckEvent).mockResolvedValue(reply1);
  t.talk.hearPttStart();
  expect(t.view().messages?.at(-1)).toMatchObject({ who: 'child', text: '…', label: '正在听你说' });
  t.talk.hearPttDrop();
  expect(t.view().messages?.some((m) => m.label === '正在听你说')).toBe(false);
  t.talk.hearPttStart(); t.talk.hearPttText('不够');
  expect(t.view().messages?.some((m) => m.who === 'child' && m.text === '不够')).toBe(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(sendCheckEvent).toHaveBeenCalledWith({ checkId: 'c1', item: 0 }, { type: 'child', text: '不够' }, 'sess-ptt', expect.any(AbortSignal));
  t.talk.leave();
};

const checkHoldQueue = async () => {
  const t = await setup();
  let resolveFirst!: (v: CheckTurn) => void;
  vi.mocked(sendCheckEvent).mockImplementationOnce(() => new Promise((r) => { resolveFirst = r; })).mockResolvedValueOnce(reply2);
  t.talk.send({ type: 'child', text: '第一句' });
  t.talk.pauseSilence(); t.talk.hearPttStart(); t.talk.hearPttText('第二句');
  expect([hasChildText(t, '第二句').length, vi.mocked(sendCheckEvent).mock.calls.length]).toEqual([1, 1]);
  t.talk.resumeSilence(); resolveFirst(reply1);
  await vi.advanceTimersByTimeAsync(0); await vi.advanceTimersByTimeAsync(0);
  expect(t.say).not.toHaveBeenCalledWith('13 减 8 等于几？', expect.anything());
  expect(sendCheckEvent).toHaveBeenNthCalledWith(2, { checkId: 'c1', item: 0 }, { type: 'child', text: '第二句' }, 'sess-ptt', expect.any(AbortSignal));
  t.talk.leave();
};

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('talk-controller push-to-talk hold & queue (T189 PANEL)', () => {
  beforeEach(() => { vi.mocked(sendCheckEvent).mockReset(); });
  it('shows green … bubble on release, replaces with her words, or drops on failure', checkPttBubble);
  it('shows a tutor turn arriving during a hold without speaking it until the hold ends', async () => {
    const t = await setup();
    let resolveReq!: (v: CheckTurn) => void;
    vi.mocked(sendCheckEvent).mockImplementation(() => new Promise((r) => { resolveReq = r; }));
    t.talk.send({ type: 'child', text: '先问一个' });
    t.talk.pauseSilence(); resolveReq(reply1);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.view().messages?.some((m) => m.who === 'tutor' && m.text === '13 减 8 等于几？')).toBe(true);
    expect(t.say).not.toHaveBeenCalled();
    t.talk.resumeSilence();
    expect(t.say).toHaveBeenCalledWith('13 减 8 等于几？', expect.anything());
    t.talk.leave();
  });
  it('queues PTT words while a request is running and sends them right after it finishes', checkHoldQueue);
  it('keeps the click-opened talkMic alive across start(undefined, true) and closes it on leave', async () => {
    const talkMic = makeStubMic();
    vi.useFakeTimers(); vi.stubGlobal('document', { hidden: false });
    vi.mocked(startCheckTalk).mockResolvedValue(opening);
    const talk = createCheckController({ checkId: 'c1', item: 0 }, { say: vi.fn(), stopSpeech: vi.fn(), update: vi.fn(), answer: vi.fn(), written: vi.fn(), pushToTalk: true });
    talk.setTalkMic(talkMic); talk.start(undefined, true);
    await vi.advanceTimersByTimeAsync(0);
    expect([talkMic.close.mock.calls.length, talkMic.retire.mock.calls.length]).toEqual([0, 0]);
    talk.leave();
    expect(talkMic.retire).toHaveBeenCalledTimes(1);
  });
  it('B2 repro A: blocks holds during pending stop and permanently retires mic when stop finishes', { meta: { guards: ['R410.3'] } }, async () => {
    expect(await checkReproA()).toEqual([0, 1]);
  });
  it('B2 repro B: unblocks holds if stop fails (HTTP 500), then retires mic when a later stop succeeds', () => checkReproB());
  it('B2 repro C: retires mic on leave (pagehide) and on expired reply so a restored page can never reopen it', () => checkReproC());
  it('F3: reopens mic on first userAction after returning from hidden, never on visibilitychange or without a running talk', { meta: { guards: ['R410.6'] } }, async () => {
    expect(await checkUserActionReopen()).toEqual([0, 2]);
  });
});
