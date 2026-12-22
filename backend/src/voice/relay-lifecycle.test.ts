import { afterEach, expect, it, vi } from 'vitest';
import { startRelay } from './relay';
import { fakeVoice, FAKE_USAGE } from './fake-provider';
import { summarize } from '../memory/summary';
import type { VoiceEvents, VoiceProvider, VoiceSession } from './types';

const settings = { tutorName: '喵老师', childName: '小雨', voice: 'v1', speed: 0 };
const sheet = (title: string) => JSON.stringify({ type: 'sheet', reply: { ok: true, sheet: {
  worksheetId: title, title, subject: 'math', skipped: [], items: [
    { question: '1+1=', student_answer: '2', correct_answer: '2', is_correct: true, read_confidence: 1, check: { kind: 'arith', expr: '1+1' } },
  ],
} } });
const setup = async (provider = fakeVoice({ silent: true }).provider) => {
  const trace: object[] = [];
  const r = await startRelay({ provider, settings, now: () => new Date(0), record: (row) => trace.push({ usage: row.ref }),
    socket: { sendJson: (m) => trace.push(m), sendBinary: () => trace.push({ audio: true }), close: () => trace.push({ socketClosed: true }) },
    tools: { practice: async () => { throw Error('unused'); }, learner: () => summarize([], new Date(0)), save: () => undefined },
  });
  return { r, trace };
};
afterEach(() => vi.useRealTimers());

it('B16 cancellation and reconnect traces isolate callbacks but preserve late usage', async () => {
  vi.useFakeTimers();
  const f = fakeVoice({ silent: true });
  const { r, trace } = await setup(f.provider);
  const retired = f.emit();
  r.onText(sheet('new'));
  await vi.advanceTimersByTimeAsync(0);
  await r.onClose();
  const before = trace.length;
  retired.botText?.('stale', true); retired.audio?.(Buffer.alloc(2)); retired.usage?.(FAKE_USAGE);
  expect(trace.slice(before)).toEqual([{ usage: 'fake-session' }]);
});

it('B16 newest photo wins when provider opens complete in reverse order', { meta: { guards: ['R103.1'] } }, async () => {
  vi.useFakeTimers();
  const f = fakeVoice({ silent: true });
  const finish: Array<() => void> = [];
  let opens = 0;
  const provider: VoiceProvider = { ...f.provider, open: async (o, on) => {
    const s = await f.provider.open(o, on);
    if (opens++ === 0) return s;
    return new Promise<VoiceSession>((resolve) => finish.push(() => resolve(s)));
  } };
  const { r, trace } = await setup(provider);
  r.onText(sheet('older')); r.onText(sheet('newest'));
  await vi.advanceTimersByTimeAsync(0);
  finish[1]!(); await vi.advanceTimersByTimeAsync(0);
  finish[0]!(); await vi.advanceTimersByTimeAsync(0);
  expect(trace.filter((m) => 'type' in m && m.type === 'ready')).toHaveLength(2);
  expect(f.said).toHaveLength(1);
  await r.onClose();
});

it('B16 close control settles photo work and ignores later browser input', { meta: { guards: ['R100.1'] } }, async () => {
  vi.useFakeTimers();
  const f = fakeVoice({ silent: true }); const { r, trace } = await setup(f.provider);
  f.emit().toolCalls?.([{ callId: 'photo', name: 'check_homework', args: {} }]);
  r.onText('{"type":"close"}');
  await vi.advanceTimersByTimeAsync(0);
  const before = trace.length;
  r.onBinary(Buffer.alloc(2)); r.onText('{"type":"say","text":"late"}');
  expect(f.audio).toEqual([]); expect(f.said).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
  expect(trace).toHaveLength(before);
});

it('B16 a completed silent turn gets visible recovery within eight virtual seconds', { meta: { guards: ['R101.1'] } }, async () => {
  vi.useFakeTimers();
  const f = fakeVoice({ silent: true }); const { r, trace } = await setup(f.provider);
  f.emit().userText?.('synthetic answer', true);
  await vi.advanceTimersByTimeAsync(8000);
  expect(trace).toContainEqual(expect.objectContaining({ type: 'warning', code: 'response_timeout' }));
  await r.onClose(); expect(vi.getTimerCount()).toBe(0);
});

it('B17 a retired practice completion cannot publish a panel after a new photo', { meta: { guards: ['R102.1'] } }, async () => {
  vi.useFakeTimers();
  const f = fakeVoice({ silent: true }); const trace: object[] = [];
  let complete!: (v: never) => void;
  const r = await startRelay({ provider: f.provider, settings, now: () => new Date(0), record: () => undefined,
    socket: { sendJson: (m) => trace.push(m), sendBinary: () => undefined, close: () => undefined },
    tools: { practice: () => new Promise((resolve) => { complete = resolve; }), learner: () => summarize([], new Date(0)), save: () => undefined },
  });
  f.emit().toolCalls?.([{ callId: 'practice', name: 'make_practice', args: { skill: 'addition' } }]);
  r.onText(sheet('new'));
  await vi.advanceTimersByTimeAsync(0);
  const before = trace.length;
  complete({ id: 'old', subject: 'math', title: 'retired', items: [] } as never);
  await vi.advanceTimersByTimeAsync(0);
  expect(trace).toHaveLength(before);
  await r.onClose();
});

it('B18 retired captions cannot cancel the current generation response deadline', { meta: { guards: ['R104.1'] } }, async () => {
  vi.useFakeTimers(); const f = fakeVoice({ silent: true }); const { r, trace } = await setup(f.provider);
  const old = f.emit(); r.onText(sheet('current')); await vi.advanceTimersByTimeAsync(0);
  f.emit().userText?.('synthetic', true);
  await vi.advanceTimersByTimeAsync(4000);
  old.botText?.('retired', true); old.speechStarted?.();
  await vi.advanceTimersByTimeAsync(4000);
  expect(trace).toContainEqual(expect.objectContaining({ type: 'warning', code: 'response_timeout' }));
  expect(trace).not.toContainEqual(expect.objectContaining({ type: 'botText', text: 'retired' }));
  await r.onClose(); expect(vi.getTimerCount()).toBe(0);
});

it('B18 audio settles a turn while interruption and provider close release pending deadlines', async () => {
  vi.useFakeTimers(); const f = fakeVoice({ silent: true }); const { r, trace } = await setup(f.provider);
  f.emit().userText?.('one', true); f.emit().audio?.(Buffer.alloc(2));
  await vi.advanceTimersByTimeAsync(8000);
  f.emit().userText?.('two', true); r.onText('{"type":"interrupt"}');
  await vi.advanceTimersByTimeAsync(8000);
  f.emit().toolCalls?.([{ callId: 'pending', name: 'check_homework', args: {} }]);
  f.emit().closed?.(); await vi.advanceTimersByTimeAsync(0);
  expect(vi.getTimerCount()).toBe(0);
  expect(trace).not.toContainEqual(expect.objectContaining({ code: 'response_timeout' }));
  const before = trace.length;
  f.emit().botText?.('late', true); f.emit().usage?.(FAKE_USAGE);
  expect(trace.slice(before)).toEqual([{ usage: 'fake-session' }]);
  await r.onClose(); expect(f.closed()).toBe(1);
});

it('keeps the new turn deadline when a cancelled reply leaks another audio frame', { meta: { guards: ['R111.1'] } }, async () => {
  vi.useFakeTimers();
  const f = fakeVoice({ silent: true });
  const { r, trace } = await setup(f.provider);
  f.emit().userText?.('first', true);
  r.onText('{"type":"interrupt"}');
  f.emit().userText?.('second', true);
  f.emit().audio?.(Buffer.alloc(2));
  await vi.advanceTimersByTimeAsync(8000);
  expect(trace).toContainEqual(expect.objectContaining({ code: 'response_timeout' }));
  expect(trace).not.toContainEqual({ audio: true });
  await r.onClose();
});

it('lets fresh audio settle a turn after cancellation only after its start marker', async () => {
  vi.useFakeTimers();
  const f = fakeVoice({ silent: true });
  const { r, trace } = await setup(f.provider);
  r.onText('{"type":"interrupt"}');
  f.emit().userText?.('next', true);
  f.emit().audioStarted?.();
  f.emit().audio?.(Buffer.alloc(2));
  await vi.advanceTimersByTimeAsync(8000);
  expect(trace).toContainEqual({ audio: true });
  expect(trace).not.toContainEqual(expect.objectContaining({ code: 'response_timeout' }));
  await r.onClose();
});

// The adapter's own protection, apart from the deadline the reducer keeps (relay-state.test.ts).
it('never forwards a cancelled reply audio frame to the browser before the start marker', { meta: { guards: ['R111.3'] } }, async () => {
  vi.useFakeTimers();
  const f = fakeVoice({ silent: true });
  const { r, trace } = await setup(f.provider);
  f.emit().userText?.('first', true);
  r.onText('{"type":"interrupt"}');
  f.emit().userText?.('second', true);
  f.emit().audio?.(Buffer.alloc(2));
  expect(trace).not.toContainEqual({ audio: true });
  f.emit().audioStarted?.();
  f.emit().audio?.(Buffer.alloc(2));
  expect(trace).toContainEqual({ audio: true });
  await r.onClose();
});
