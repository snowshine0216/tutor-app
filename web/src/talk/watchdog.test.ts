import { describe, it, expect } from 'vitest';
import { STALL_MS, stalled } from './watchdog';

describe('R71 (I1, D61): stalled — her line was the last thing the page heard and nothing came after it', () => {
  const at = 1_000_000;
  it('is stalled 8 s after her line (finished or not) with nothing since', { meta: { guards: ['R71.6'] } }, () => {
    expect(STALL_MS).toBe(8_000);
    expect(stalled({ type: 'userText', at }, at + 8_000)).toBe(true);
    expect(stalled({ type: 'userText', at }, at + 7_999)).toBe(false);
  });
  it('is never stalled after anything from the tutor side (audio, captions, a tool starting, ready)', { meta: { guards: ['R71.5'] } }, () => {
    ['botText', 'audio', 'tool', 'toolDone', 'ready', 'show', 'audioDone'].forEach((type) =>
      expect(stalled({ type, at }, at + 60_000)).toBe(false));
  });
});
