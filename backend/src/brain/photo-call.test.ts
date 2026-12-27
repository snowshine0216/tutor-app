import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { gradePhoto } from './grade';
import { readLesson } from './reading';
import type { BrainProvider, CompleteRequest, CompleteResult } from './types';

const image = { mime: 'image/png', base64: 'synthetic' };
const entry = { label: '19', sentence: 'How many shells?', meaning: '有多少贝壳？', prompt: '你想试试吗？' };
const partial = JSON.stringify({ subject: 'math', visibleLabels: ['19', '20'], questions: [entry] });
const reply = (text: string, finishReason = 'stop'): CompleteResult =>
  ({ text, finishReason, usage: { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, reasoningTokens: 0 }, latencyMs: 0 });
type Attempt = { ms: number; text: string; finishReason?: string };

const setup = (...attempts: Attempt[]) => {
  const complete = vi.fn((req: CompleteRequest) => {
    const next = attempts.shift();
    return new Promise<CompleteResult>((resolve, reject) => {
      const id = next && setTimeout(() => resolve(reply(next.text, next.finishReason)), next.ms);
      req.signal?.addEventListener('abort', () => { clearTimeout(id); reject(req.signal?.reason); }, { once: true });
    });
  });
  const provider: BrainProvider = { id: 'qwen', model: 'qwen3.8-flash', complete };
  return { provider, complete, effort: 'low' as const, record: vi.fn(), diagnostic: vi.fn(), now: () => new Date() };
};

type Deps = ReturnType<typeof setup>;
const read = (d: Deps) => readLesson(d, image, '');
const grade = (d: Deps) => gradePhoto(d, { image, subject: 'auto' });
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('read and grade end at one 150s deadline, even when a retry is already in flight', { meta: { guards: ['R347.1'] } }, async () => {
  const a = setup({ ms: 74_000, text: 'bad' });
  const b = setup({ ms: 74_000, text: 'bad' });
  const settled = Promise.allSettled([read(a), grade(b)]);
  await vi.advanceTimersByTimeAsync(149_999);
  const requests = [...a.complete.mock.calls, ...b.complete.mock.calls].flat();
  const signals = requests.map(req => req.signal);
  const before = signals.map(signal => signal?.aborted);
  await vi.advanceTimersByTimeAsync(1);
  expect(before).toEqual([false, false, false, false]);
  expect(signals.every(signal => signal?.aborted)).toBe(true);
  expect(signals[0]).toBe(signals[1]);
  expect(signals[2]).toBe(signals[3]);
  expect(await settled).toEqual(Array(2).fill({ status: 'rejected', reason: expect.objectContaining({ code: 'timeout' }) }));
});

it('after half the budget, a valid partial inventory returns immediately without retry', { meta: { guards: ['R347.2'] } }, async () => {
  const d = setup({ ms: 75_001, text: partial });
  const result = read(d).catch(error => error);
  await vi.advanceTimersByTimeAsync(75_001);
  expect(d.complete).toHaveBeenCalledTimes(1);
  await expect(result).resolves.toMatchObject({ skipped: ['20'] });
});

it('allows the single retry at exactly half the budget', { meta: { guards: ['R347.3'] } }, async () => {
  const d = setup({ ms: 75_000, text: 'bad' }, { ms: 1, text: partial });
  const result = read(d).catch(error => error);
  await vi.advanceTimersByTimeAsync(75_001);
  await expect(result).resolves.toMatchObject({ skipped: ['20'] });
  expect(d.complete).toHaveBeenCalledTimes(2);
});

it('treats explicit unreadable as final on both photo paths', { meta: { guards: ['R348.1'] } }, async () => {
  const d = setup({ ms: 1, text: '{"unreadable":true}' }, { ms: 1, text: '{"unreadable":true}' });
  const results = Promise.allSettled([read(d), grade(d)]);
  await vi.advanceTimersByTimeAsync(1);
  expect(d.complete).toHaveBeenCalledTimes(2);
  expect(await results).toEqual(Array(2).fill({ status: 'rejected', reason: expect.objectContaining({ code: 'unreadable' }) }));
});

it('reports bad_reply for invalid replies and logs only safe rejection and repair metadata', { meta: { guards: ['R348.2', 'R349.1'] } }, async () => {
  const broken = '{"private worksheet text":';
  const repaired = JSON.stringify({ subject: 'math', questions: [{ ...entry, meaning: '' }] });
  const d = setup({ ms: 1, text: broken }, { ms: 1, text: broken }, { ms: 1, text: repaired });
  const invalid = expect(grade(d)).rejects.toMatchObject({ code: 'bad_reply' });
  await vi.advanceTimersByTimeAsync(2);
  await invalid;
  const valid = read(d);
  await vi.advanceTimersByTimeAsync(1);
  await valid;
  expect(d.diagnostic.mock.calls.flat()).toEqual([
    { reason: 'invalid_reply', outputBytes: Buffer.byteLength(broken), finishReason: 'stop' },
    { reason: 'invalid_reply', outputBytes: Buffer.byteLength(broken), finishReason: 'stop' },
    { reason: 'reading_fields', outputBytes: Buffer.byteLength(repaired), finishReason: 'stop' },
  ]);
});

it('does not repeat a reply cut off at the token limit', { meta: { guards: ['R349.2'] } }, async () => {
  const d = setup({ ms: 1, text: '{"questions":[', finishReason: 'length' });
  const result = read(d).catch(error => error);
  await vi.advanceTimersByTimeAsync(1);
  expect(d.complete).toHaveBeenCalledTimes(1);
  await expect(result).resolves.toMatchObject({ code: 'bad_reply' });
  expect(d.diagnostic).toHaveBeenCalledWith({ reason: 'token_limit', outputBytes: 14, finishReason: 'length' });
});

const ignoresAbort = () => new Promise<CompleteResult>(() => {});

it('returns the first readable partial page when a retry overruns the budget, even if abort is ignored', { meta: { guards: ['R355.2'] } }, async () => {
  for (const honorsAbort of [true, false]) {
    const d = setup({ ms: 10_000, text: partial });
    if (!honorsAbort) d.complete.mockImplementationOnce(d.complete.getMockImplementation()!).mockImplementation(ignoresAbort);
    const result = read(d).catch(error => error);
    await vi.advanceTimersByTimeAsync(150_000);
    await expect(result).resolves.toMatchObject({ skipped: ['20'], questions: [expect.objectContaining({ label: '19' })] });
    expect(d.complete).toHaveBeenCalledTimes(2);
    expect(d.complete.mock.calls[1][0].signal?.aborted).toBe(true);
    expect(d.record.mock.calls.map(([row]) => row.ok)).toEqual([true, false]);
  }
});

it('G9: each rejected, repaired, or partial reply uses one priced row with safe failure reasons', { meta: { guards: ['R354.9'] } }, async () => {
  const d = setup();
  const unreadable = '{"unreadable":true,"private":"worksheet contents"}';
  const repaired = JSON.stringify({ subject: 'math', questions: [{ ...entry, meaning: '' }] });
  for (const text of ['private worksheet contents', repaired, partial, partial, unreadable, '{"items":[]}']) {
    d.complete.mockResolvedValueOnce({ ...reply(text), usage: { inputTokens: 1000, outputTokens: 700, cachedInputTokens: 0 } });
  }
  await read(d);
  await read(d);
  await expect(read(d)).rejects.toMatchObject({ code: 'unreadable' });
  await expect(grade(d)).rejects.toMatchObject({ code: 'no_items' });
  const rows = d.record.mock.calls.flat();
  expect(rows.map(r => [r.ok, r.error])).toEqual([[false, 'invalid_reply'], [true, undefined],
    [true, undefined], [true, undefined], [false, 'unreadable'], [false, 'no_items']]);
  expect(rows).toEqual(Array(6).fill(expect.objectContaining({ inputTokens: 1000, outputTokens: 700 })));
  expect(rows.every(row => row.cost > 0)).toBe(true);
});

it('G4: a slow first call plus a slow retry can succeed on both photo paths', { meta: { guards: ['R354.41'] } }, async () => {
  const a = setup({ ms: 70_000, text: 'bad' }, { ms: 74_000, text: partial });
  const b = setup({ ms: 70_000, text: 'bad' }, { ms: 74_000, text: '{"items":[{"question":"1 + 2 ="}]}' });
  const results = Promise.allSettled([read(a), grade(b)]);
  await vi.advanceTimersByTimeAsync(144_000);
  expect(await results).toEqual([
    { status: 'fulfilled', value: expect.objectContaining({ skipped: ['20'] }) },
    { status: 'fulfilled', value: expect.objectContaining({ items: [expect.objectContaining({ question: '1 + 2 =' })] }) },
  ]);
  expect([a.complete.mock.calls.length, b.complete.mock.calls.length]).toEqual([2, 2]);
});
