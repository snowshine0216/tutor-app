import { describe, it, expect } from 'vitest';
import { voiceRow } from './usage';

describe('voiceRow (Seeduplex usage → ledger row)', () => {
  it('maps text and audio tokens and prices it in CNY', () => {
    const r = voiceRow({ inputText: 100, inputAudio: 20, cachedText: 5, cachedAudio: 0, outputText: 10, outputAudio: 50 },
      { model: 'seeduplex-1.2.6.1', purpose: 'speak', ref: 'r1', now: new Date(1000), latencyMs: 900 });
    expect(r).toMatchObject({
      ts: 1000, kind: 'voice', provider: 'doubao', model: 'seeduplex-1.2.6.1', purpose: 'speak', ref: 'r1', ok: true, latencyMs: 900,
      inputTokens: 100, cachedInputTokens: 5, outputTokens: 10, inputAudioTokens: 20, cachedAudioTokens: 0, outputAudioTokens: 50, currency: 'CNY',
    });
    expect(r.cost).toBeGreaterThan(0);
  });
});
