import { expect, vi } from 'vitest';
import type { CheckTurn } from '@tutor/shared';
import { createCheckController } from './check-controller';
import { sendCheckEvent, startCheckTalk } from './check-api';
import { openTalkMic, type TalkMicDeps } from '../voice/talk-mic';

const opening: CheckTurn = {
  kind: 'turn', step: 0, steps: 2, session: 'sess-life', ended: false, wait: false,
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

const setupWithMic = async (doc = { hidden: false }) => {
  vi.useFakeTimers(); vi.stubGlobal('document', doc);
  vi.mocked(startCheckTalk).mockResolvedValue(opening);
  const run = { say: vi.fn(), stopSpeech: vi.fn(), update: vi.fn(), answer: vi.fn(), written: vi.fn(), pushToTalk: true };
  const talk = createCheckController({ checkId: 'c1', item: 0 }, run);
  const mic = makeLiveMic();
  talk.setTalkMic(mic.talkMic); talk.start(undefined, true);
  await vi.advanceTimersByTimeAsync(0);
  return { talk, mic, doc };
};

export const checkReproA = async () => {
  const { talk, mic } = await setupWithMic();
  let resolveStop!: (v: CheckTurn) => void;
  vi.mocked(sendCheckEvent).mockImplementation(() => new Promise((r) => { resolveStop = r; }));
  talk.send({ type: 'stop' });
  mic.talkMic.resume(); mic.talkMic.reopen();
  expect([mic.liveCount(), mic.talkMic.begin()]).toEqual([0, false]);
  resolveStop({ ...opening, ended: true, lines: [] });
  await vi.advanceTimersByTimeAsync(0);
  mic.talkMic.reopen();
  return [mic.liveCount(), mic.totalTracks()];
};

export const checkReproB = async () => {
  const { talk, mic } = await setupWithMic();
  vi.mocked(sendCheckEvent).mockRejectedValueOnce(new Error('HTTP 500'));
  talk.send({ type: 'stop' });
  expect(mic.liveCount()).toBe(0);
  await vi.advanceTimersByTimeAsync(0);
  mic.talkMic.reopen(); await vi.advanceTimersByTimeAsync(0);
  expect([mic.liveCount(), mic.talkMic.begin()]).toEqual([1, true]);
  mic.talkMic.end();
  vi.mocked(sendCheckEvent).mockResolvedValueOnce({ ...opening, ended: true, lines: [] });
  talk.send({ type: 'stop' }); await vi.advanceTimersByTimeAsync(0);
  mic.talkMic.reopen();
  expect([mic.liveCount(), mic.totalTracks()]).toEqual([0, 2]);
};

export const checkReproC = async () => {
  const a = await setupWithMic();
  a.talk.leave(); a.mic.talkMic.reopen();
  expect([a.mic.liveCount(), a.mic.totalTracks(), a.mic.talkMic.begin()]).toEqual([0, 1, false]);
  const b = await setupWithMic();
  vi.mocked(sendCheckEvent).mockResolvedValueOnce({ kind: 'expired', message: '这次讲题结束啦。' } as never);
  b.talk.send({ type: 'child', text: 'hi' }); await vi.advanceTimersByTimeAsync(0);
  b.mic.talkMic.reopen();
  expect([b.mic.liveCount(), b.mic.totalTracks(), b.mic.talkMic.begin()]).toEqual([0, 1, false]);
};

export const checkUserActionReopen = async () => {
  const { talk, mic, doc } = await setupWithMic({ hidden: false });
  expect([mic.liveCount(), mic.totalTracks()]).toEqual([1, 1]);
  doc.hidden = true; talk.visibility();
  doc.hidden = false; talk.visibility(); await vi.advanceTimersByTimeAsync(0);
  expect([mic.liveCount(), mic.totalTracks()]).toEqual([0, 1]);
  talk.userAction({ closest: () => ({ textContent: ' 结束 ' }) } as unknown as EventTarget);
  await vi.advanceTimersByTimeAsync(0);
  expect([mic.liveCount(), mic.totalTracks()]).toEqual([0, 1]);
  talk.userAction(null); await vi.advanceTimersByTimeAsync(0);
  expect([mic.liveCount(), mic.totalTracks()]).toEqual([1, 2]);
  talk.leave(); talk.userAction(null); await vi.advanceTimersByTimeAsync(0);
  return [mic.liveCount(), mic.totalTracks()];
};
