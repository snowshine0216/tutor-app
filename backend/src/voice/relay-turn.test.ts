// T128 part 5 (VOICE): single relay turn counter, stale note replacement, and next_question focus guard.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChosenNotes } from '../memory/notes';
import { beVerb, defer, hasTimeout, mathNote, openReading, openTalk, parseRaw, readingTriggers, runReadingDuringPick, waitFor, waitResults } from './relay-turn-fixtures';

const runTalkTryTwo = async () => {
  const first = defer<ChosenNotes>();
  const second = defer<ChosenNotes>();
  let n = 0;
  const h = await openTalk(() => ((n += 1) === 1 ? first.promise : second.promise));
  h.f.emit().toolCalls?.([{ callId: 'p1', name: 'make_practice', args: { skill: '加法' } }]);
  await waitResults(h.f.raw, 1);
  h.f.emit().toolCalls?.([{ callId: 'r0', name: 'record_attempt', args: { source: 'practice', id: 1, answer: '1' } }]);
  first.resolve({ via: 'pick', notes: [] });
  await waitResults(h.f.raw, 2);
  h.f.emit().toolCalls?.([{ callId: 'r1', name: 'record_attempt', args: { source: 'practice', id: 1, answer: '12' } }]);
  h.f.emit().userText?.('是13', true);
  second.resolve({ via: 'pick', notes: [mathNote] });
  await waitResults(h.f.raw, 3);
  const out = parseRaw(h.f.raw)[2];
  const saved = h.saved.length;
  await h.relay.onClose();
  return { out, saved };
};

describe('relay turn counter and stale note replacement (part 5)', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('VOICE: reading get_method returns superseded stale result after reply, advance or setFocus during pick', { meta: { guards: ['R330.62'] } }, async () => {
    for (const trigger of readingTriggers) {
      const res = await runReadingDuringPick({ callId: 'm1', name: 'get_method', args: { n: 1 } }, trigger);
      expect(res.output).not.toHaveProperty('notes');
      expect(res.output).toMatchObject({ stale: true });
      expect(String(res.output.next)).toMatch(/新/);
    }
  });

  it('VOICE: reading wrong-answer notes return superseded stale result after reply, advance or setFocus during pick', { meta: { guards: ['R330.63'] } }, async () => {
    for (const trigger of readingTriggers) {
      let saved = 0;
      const res = await runReadingDuringPick({ callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'a. am' } }, trigger, () => { saved += 1; });
      expect(res.output).toMatchObject({ stale: true });
      expect(res.output).not.toHaveProperty('right');
      expect(res.output).not.toHaveProperty('correct_answer');
      expect(res.output).not.toHaveProperty('notes');
      expect(String(res.output.next)).toMatch(/新/);
      expect(saved).toBe(1);
    }
  });

  it('VOICE: reading get_method and wrong-answer notes stay valid after blank text or ignored echo', { meta: { guards: ['R330.64'] } }, async () => {
    const r1 = await runReadingDuringPick({ callId: 'm1', name: 'get_method', args: { n: 1 } }, (h) => { h.f.emit().userText?.('', true); });
    expect(r1.output).toMatchObject({ notes: [{ topic: 'am is are' }] });
    const g2 = defer<ChosenNotes>();
    const h2 = await openReading({ initialFocus: 2, notes: () => g2.promise });
    expect(h2.kit.resolveTurn('跳过', 1).kind).toBe('advance');
    h2.f.emit().toolCalls?.([{ callId: 'c1', name: 'check_answer', args: { n: 2, answer: 'a. am' } }]);
    h2.f.emit().userText?.('跳过', true);
    g2.resolve({ via: 'pick', notes: [beVerb] });
    await waitResults(h2.f.raw);
    expect(parseRaw(h2.f.raw)[0].output).toMatchObject({ checked: true, right: false, notes: [{ topic: 'am is are' }] });
    await h2.relay.onClose();
  });

  it('VOICE: relay replaces late get_method output after client interrupt with stop guidance and sends no timeout warning', { meta: { guards: ['R330.78'] } }, async () => {
    vi.useFakeTimers();
    const gate = defer<ChosenNotes>();
    const h = await openReading({ notes: () => gate.promise });
    h.f.emit().userText?.('怎么做', true);
    h.f.emit().toolCalls?.([{ callId: 'm1', name: 'get_method', args: { n: 1 } }]);
    h.relay.onText(JSON.stringify({ type: 'interrupt' }));
    gate.resolve({ via: 'pick', notes: [beVerb] });
    await vi.advanceTimersByTimeAsync(9000);
    expect(parseRaw(h.f.raw)[0].output).toEqual({ stale: true, next: expect.stringMatching(/停一下|等她/) });
    expect(hasTimeout(h.sent)).toBe(false);
    await h.relay.onClose();
  });

  it('VOICE: relay replaces late record_attempt output in talk when she says something new, keeping the attempt saved', { meta: { guards: ['R330.79'] } }, async () => {
    const { out, saved } = await runTalkTryTwo();
    expect(out.callId).toBe('r1');
    expect(out.output).toMatchObject({ id: 1, right: false, tries: 2, correct_answer: '13' });
    expect(out.output).not.toHaveProperty('notes');
    expect(out.output).not.toHaveProperty('stale');
    expect(String(out.output.next)).not.toMatch(/notes 是学习记录/);
    expect(saved).toBe(1);
  });

  it('VOICE: relay replaces late get_method output on reading page when a continue question arrives during the pick', { meta: { guards: ['R330.80'] } }, async () => {
    const res = await runReadingDuringPick({ callId: 'm1', name: 'get_method', args: { n: 1 } }, (h) => { h.f.emit().userText?.('这题讲个故事吧', true); });
    expect(res.output).toEqual({ stale: true, next: expect.stringMatching(/新/) });
  });

  it('VOICE: relay keeps tool output when her finished sentence arrived before the tool call', { meta: { guards: ['R330.81'] } }, async () => {
    const gate = defer<ChosenNotes>();
    const h = await openReading({ notes: () => gate.promise });
    h.f.emit().userText?.('怎么做', true);
    h.f.emit().toolCalls?.([{ callId: 'm1', name: 'get_method', args: { n: 1 } }]);
    gate.resolve({ via: 'pick', notes: [beVerb] });
    await waitResults(h.f.raw);
    expect(parseRaw(h.f.raw)[0].output).toMatchObject({ notes: [{ topic: 'am is are' }] });
    await h.relay.onClose();
  });

  it('VOICE: relay keeps tool output when blank final or interim text arrives during the pick', { meta: { guards: ['R330.82'] } }, async () => {
    const res = await runReadingDuringPick({ callId: 'm1', name: 'get_method', args: { n: 1 } }, (h) => {
      h.f.emit().userText?.('   ', true);
      h.f.emit().userText?.('等等', false);
    });
    expect(res.output).toMatchObject({ notes: [{ topic: 'am is are' }] });
  });

  it('VOICE: relay replaces only note tools in a parallel batch and preserves call_ids and other outputs', { meta: { guards: ['R330.83'] } }, async () => {
    const gate = defer<ChosenNotes>();
    const h = await openTalk(() => gate.promise);
    h.f.emit().toolCalls?.([
      { callId: 'm1', name: 'get_method', args: { question: '8+5=?', subject: 'math' } },
      { callId: 's1', name: 'get_learner_summary', args: {} },
    ]);
    h.f.emit().userText?.('算了不问了', true);
    gate.resolve({ via: 'pick', notes: [mathNote] });
    await waitResults(h.f.raw);
    const results = parseRaw(h.f.raw);
    expect(results.map((r) => r.callId)).toEqual(['m1', 's1']);
    expect(results[0].output).toEqual({ stale: true, next: expect.stringMatching(/新/) });
    expect(results[1].output).not.toHaveProperty('stale');
    await h.relay.onClose();
  });

  it('VOICE: relay replaces late note tool output when a direct code reply or advance runs during the pick', { meta: { guards: ['R330.84'] } }, async () => {
    for (const said of ['再读一遍', '下一题']) {
      const res = await runReadingDuringPick({ callId: 'm1', name: 'get_method', args: { n: 1 } }, (h) => { h.f.emit().userText?.(said, true); });
      expect(res.output).toEqual({ stale: true, next: expect.stringMatching(/新/) });
    }
  });

  it('VOICE: relay does not restart the 8 s deadline when a stopped or superseded tool result returns', { meta: { guards: ['R330.85'] } }, async () => {
    vi.useFakeTimers();
    const gate = defer<ChosenNotes>();
    const h = await openReading({ notes: () => gate.promise });
    h.f.emit().userText?.('怎么做', true);
    h.f.emit().toolCalls?.([{ callId: 'm1', name: 'get_method', args: { n: 1 } }]);
    h.f.emit().userText?.('新问题', true);
    await vi.advanceTimersByTimeAsync(3000);
    gate.resolve({ via: 'pick', notes: [beVerb] });
    await vi.advanceTimersByTimeAsync(4999);
    expect(hasTimeout(h.sent)).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(hasTimeout(h.sent)).toBe(true);
    await h.relay.onClose();
  });

  it('VOICE: relay skips late next_question move when focus changed during the batch', { meta: { guards: ['R330.87'] } }, async () => {
    const videoGate = defer<{ taskId: string; status: string }>();
    const h = await openReading({ autoNext: true, video: () => videoGate.promise });
    h.f.emit().toolCalls?.([{ callId: 'c0', name: 'check_answer', args: { n: 1, answer: 'b. is' } }]);
    await waitResults(h.f.raw, 1);
    h.f.emit().toolCalls?.([{ callId: 'n1', name: 'next_question', args: {} }, { callId: 'v1', name: 'make_video', args: { topic: 'verb' } }]);
    await Promise.resolve();
    h.relay.onText(JSON.stringify({ type: 'focus', n: 2 }));
    h.relay.onText(JSON.stringify({ type: 'focus', n: 1 }));
    videoGate.resolve({ taskId: 't1', status: 'queued' });
    await waitResults(h.f.raw, 3);
    expect([h.getFocus(), h.focuses]).toEqual([1, [2, 1]]);
    await h.relay.onClose();
  });

  it('VOICE: relay updates focus, calls d.focus and sends updateInstructions after next_question', { meta: { guards: ['R330.88'] } }, async () => {
    const h = await openReading({ autoNext: true });
    h.f.emit().toolCalls?.([{ callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'b. is' } }]);
    await waitFor(() => h.f.raw.length === 1);
    h.f.emit().toolCalls?.([{ callId: 'n1', name: 'next_question', args: {} }]);
    await waitFor(() => h.f.raw.length === 2);
    expect([h.focuses, h.updates, h.f.updates]).toEqual([[2], [2], ['focus=2']]);
    h.relay.onText(JSON.stringify({ type: 'focus', n: 2 }));
    expect(h.focuses).toEqual([2]);
    await h.relay.onClose();
  });

  it('VOICE: relay keeps the verdict and the 8 s restart when check_answer and next_question come in one batch', { meta: { guards: ['R330.98'] } }, async () => {
    vi.useFakeTimers();
    const h = await openReading({ autoNext: true });
    h.f.emit().userText?.('嗯选第二个吧', true);
    await vi.advanceTimersByTimeAsync(5000);
    h.f.emit().toolCalls?.([{ callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'b. is' } }, { callId: 'n1', name: 'next_question', args: {} }]);
    await vi.advanceTimersByTimeAsync(4000);
    const [verdict, moved] = parseRaw(h.f.raw);
    expect(verdict.output).toMatchObject({ checked: true, right: true });
    expect(moved.output).toMatchObject({ moved: true, n: 2 });
    expect(hasTimeout(h.sent)).toBe(false);
    await h.relay.onClose();
  });
});
