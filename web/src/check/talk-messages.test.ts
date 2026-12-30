import { afterEach, expect, it, vi } from 'vitest';
import type { CheckTurn } from '@tutor/shared';
import { createCheckController } from './check-controller';
import type { MicEvent } from './check-mic';
import { sendCheckEvent, startCheckTalk } from './check-api';
import type { TalkView } from './talk-controller';

vi.mock('./check-api', () => ({ startCheckTalk: vi.fn(), sendCheckEvent: vi.fn(), leaveCheckTalk: vi.fn() }));

const line = '你写的是 6，3 够减 8 吗？';
const opening: CheckTurn = {
  kind: 'turn', step: 0, steps: 2, session: 'session', ended: false, wait: false,
  question: '3 够减 8 吗？', lines: [{ text: line, language: 'zh' }],
};
const next: CheckTurn = { ...opening, step: 1, question: '7 再加几就到 10？', lines: [{ text: '对！7 再加几就到 10？', language: 'zh' }] };

const lastView = (update: ReturnType<typeof vi.fn>): TalkView =>
  update.mock.calls.reduce((view, [patch]) => ({ ...view, ...patch }), { message: '', busy: true, retry: false, messages: [] });

const setup = async () => {
  vi.stubGlobal('document', { hidden: false });
  vi.mocked(startCheckTalk).mockResolvedValue(opening);
  const run = { say: vi.fn(), stopSpeech: vi.fn(), update: vi.fn(), answer: vi.fn(), written: vi.fn() };
  let notify: (event: MicEvent) => void = () => {};
  const talk = createCheckController({ checkId: 'check', item: 1 }, run);
  talk.start({ close: vi.fn(), connect: (_t, _s, handler) => { notify = handler; } });
  await vi.advanceTimersByTimeAsync(0);
  return { ...run, talk, emit: (event: MicEvent) => notify(event), view: () => lastView(run.update) };
};

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it('shows a hearing bubble as soon as speech starts, then her words', { meta: { guards: ['R404.20'] } }, async () => {
  vi.useFakeTimers();
  const t = await setup();
  t.emit({ type: 'speechStarted' });
  expect(t.view().messages?.at(-1)).toMatchObject({ who: 'child', text: '…', label: '正在听你说' });
  t.emit({ type: 'transcript', text: '不够' });
  expect(t.view().messages?.some(m => m.who === 'child' && m.text === '不够')).toBe(true);
  t.talk.leave();
});

it('drops the hearing bubble when speech ends without her words', { meta: { guards: ['R404.35'] } }, async () => {
  vi.useFakeTimers();
  const t = await setup();
  t.emit({ type: 'speechStarted' });
  expect(t.view().messages?.some(m => m.label === '正在听你说')).toBe(true);
  t.emit({ type: 'speechEnded' });
  expect(t.view().messages?.some(m => m.label === '正在听你说')).toBe(false);
  t.talk.leave();
});

it('drops the hearing bubble on unheard, echo or a closed microphone', { meta: { guards: ['R404.21'] } }, async () => {
  vi.useFakeTimers();
  const t = await setup();
  t.emit({ type: 'speechStarted' });
  expect(t.view().messages?.some(m => m.label === '正在听你说')).toBe(true);
  t.emit({ type: 'unheard' });
  expect(t.view().messages?.some(m => m.label === '正在听你说')).toBe(false);
  t.emit({ type: 'speechStarted' });
  t.emit({ type: 'transcript', text: line });
  expect(t.view().messages?.some(m => m.who === 'child')).toBe(false);
  t.emit({ type: 'speechStarted' });
  t.emit({ type: 'closed' });
  expect(t.view().messages?.some(m => m.label === '正在听你说')).toBe(false);
  t.talk.leave();
});

it('adds typed answers, tapped pieces and 我不懂, and skips repeat and silence', { meta: { guards: ['R404.22'] } }, async () => {
  vi.useFakeTimers();
  vi.mocked(sendCheckEvent).mockResolvedValue(next);
  const t = await setup();
  t.talk.send({ type: 'child', text: '不够' });
  await vi.advanceTimersByTimeAsync(0);
  expect(t.view().messages?.some(m => m.who === 'child' && m.text === '不够')).toBe(true);
  t.talk.send({ type: 'dont_understand' });
  await vi.advanceTimersByTimeAsync(0);
  expect(t.view().messages?.some(m => m.who === 'child' && m.text === '我不懂')).toBe(true);
  const before = t.view().messages?.filter(m => m.who === 'child').length;
  t.talk.send({ type: 'repeat' });
  t.talk.send({ type: 'silence', elapsedMs: 1 });
  await vi.advanceTimersByTimeAsync(0);
  expect(t.view().messages?.filter(m => m.who === 'child').length).toBe(before);
  t.talk.leave();
});

it('does not add the same tutor line twice in a row, and clears the list on restart', { meta: { guards: ['R404.23'] } }, async () => {
  vi.useFakeTimers();
  const t = await setup();
  expect(t.view().messages?.filter(m => m.who === 'tutor' && m.text === line).length).toBe(1);
  t.say.mock.calls[0][1].onSettled();
  t.emit({ type: 'speechStarted' });
  t.emit({ type: 'speechEnded' });
  expect(t.view().messages?.filter(m => m.who === 'tutor' && m.text === line).length).toBe(1);
  t.talk.send({ type: 'child', text: '不够' });
  t.talk.restart();
  await vi.advanceTimersByTimeAsync(0);
  expect(t.view().messages?.some(m => m.who === 'child')).toBe(false);
  t.talk.leave();
});

it('keeps her message when the request fails, and shows thinking while the tutor prepares', { meta: { guards: ['R404.24'] } }, async () => {
  vi.useFakeTimers();
  vi.mocked(sendCheckEvent).mockRejectedValue(new Error('offline'));
  const t = await setup();
  t.talk.send({ type: 'child', text: '不够' });
  expect(t.view().messages?.some(m => m.label === '喵老师在想')).toBe(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(t.view().messages?.some(m => m.who === 'child' && m.text === '不够')).toBe(true);
  t.talk.leave();
});

it('shows the same typed answer again, and each spoken line once, also when two wait', { meta: { guards: ['R404.40'] } }, async () => {
  vi.useFakeTimers();
  vi.mocked(sendCheckEvent).mockResolvedValue(next);
  const t = await setup();
  const hers = () => t.view().messages?.filter(m => m.who === 'child').map(m => m.text);
  t.talk.send({ type: 'child', text: '好' });
  await vi.advanceTimersByTimeAsync(0);
  t.talk.send({ type: 'child', text: '好' });
  t.emit({ type: 'transcript', text: '不够' });
  t.emit({ type: 'transcript', text: '再加三' });
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(0);
  expect(hers()).toEqual(['好', '好', '不够', '再加三']);
  t.talk.leave();
});
