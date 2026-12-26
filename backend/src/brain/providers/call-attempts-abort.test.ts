import { describe, expect, it } from 'vitest';
import { FriendlyError } from '../call';
import { createAttemptTracker, wrapFetchWithAttempts } from './call-attempts';

// Review of T142: an attempt ends when it is stopped, not when its body finally notices.
const stalled = (status: number) => new Response(new ReadableStream<Uint8Array>({
  start: (c) => c.enqueue(new TextEncoder().encode('{')), // never closes and never reacts to abort
}), { status });
const outcomes = (t: ReturnType<typeof createAttemptTracker>) => t.snapshot().attempts?.map((a) => a.outcome);

describe('an attempt stopped while its body is still arriving', () => {
  it('is recorded as a timeout before the retry finishes', { meta: { guards: ['R357.8'] } }, async () => {
    const tracker = createAttemptTracker();
    const replies = [stalled(200), new Response('{}', { status: 200 })];
    const wrapped = wrapFetchWithAttempts(async () => replies.shift()!, tracker);
    const sdkTimeout = new AbortController();
    const first = await wrapped('https://x.test', { signal: sdkTimeout.signal });
    void first.text().catch(() => undefined);
    sdkTimeout.abort();
    await (await wrapped('https://x.test', { signal: new AbortController().signal })).json();
    expect(outcomes(tracker)).toEqual(['timeout', 200]);
  });

  it('records why the call stopped, not the unread error status', { meta: { guards: ['R357.9'] } }, async () => {
    for (const [reason, outcome] of [[new FriendlyError('timeout', 'late'), 'timeout'], [undefined, 'aborted']] as const) {
      const tracker = createAttemptTracker();
      const caller = new AbortController();
      const wrapped = wrapFetchWithAttempts(async () => stalled(400), tracker, caller.signal);
      const res = await wrapped('https://x.test', { signal: caller.signal });
      void res.text().catch(() => undefined);
      caller.abort(reason);
      tracker.finishInFlight('aborted');
      expect(outcomes(tracker)).toEqual([outcome]);
    }
  });

  it('keeps the status of an error reply whose body was dropped before a retry', { meta: { guards: ['R357.10'] } }, async () => {
    const tracker = createAttemptTracker();
    const attempt = new AbortController();
    const res = await wrapFetchWithAttempts(async () => stalled(503), tracker)('https://x.test', { signal: attempt.signal });
    await res.body?.cancel();
    attempt.abort();
    expect(outcomes(tracker)).toEqual([503]);
  });
});
