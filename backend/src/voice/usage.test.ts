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
    expect(r.meta).toBeUndefined();
  });

  it('includes worksheetId in meta when provided and omits it when empty', () => {
    const u = { inputText: 1, inputAudio: 2, cachedText: 0, cachedAudio: 0, outputText: 3, outputAudio: 4 };
    const withWs = voiceRow(u, { model: 'seeduplex-1.2.6.1', purpose: 'teach-asr', ref: 's1', worksheetId: 'ws-9', now: new Date(1000) });
    const emptyWs = voiceRow(u, { model: 'seeduplex-1.2.6.1', purpose: 'teach-asr', ref: 's1', worksheetId: '', now: new Date(1000) });
    expect(withWs.meta).toEqual({ worksheetId: 'ws-9' });
    expect(emptyWs.meta).toBeUndefined();
  });
});
