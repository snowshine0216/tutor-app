import { expect, it, vi } from 'vitest';
import { EMPTY_NOTES } from '../memory/question-notes';
import { defer, hasTimeout, openReading, parseRaw } from './relay-turn-fixtures';

it('SAFE: a blank final after stop reaches the page without arming the silence warning', { meta: { guards: ['R341.9'] } }, async () => {
  vi.useFakeTimers();
  const gate = defer<typeof EMPTY_NOTES>();
  const h = await openReading({ notes: () => gate.promise });
  try {
    h.f.emit().toolCalls?.([{ callId: 'method', name: 'get_method', args: { n: 1 } }]);
    h.relay.onText(JSON.stringify({ type: 'interrupt' }));
    h.f.emit().userText?.(' ', true);
    gate.resolve(EMPTY_NOTES);
    await vi.advanceTimersByTimeAsync(8_001);
    expect(parseRaw(h.f.raw)[0].output.stale).toBe(true);
    expect(h.sent).toContainEqual({ type: 'userText', text: ' ', final: true });
    expect(hasTimeout(h.sent)).toBe(false);
  } finally { await h.relay.onClose(); vi.useRealTimers(); }
});
