// One ledger row per Seeduplex response.done, priced by the voice cost engine (CNY).
import type { UsageRow } from '../usage/ledger';
import { voiceCost } from '../usage/cost';
import type { VoiceUsage } from './seeduplex/events';

export const voiceRow = (u: VoiceUsage, m: { model: string; purpose: string; ref?: string; now: Date; latencyMs?: number }): UsageRow => {
  const { cost, currency } = voiceCost(u);
  return {
    ts: m.now.getTime(), kind: 'voice', provider: 'doubao', model: m.model, purpose: m.purpose, ref: m.ref, ok: true, latencyMs: m.latencyMs,
    inputTokens: u.inputText, cachedInputTokens: u.cachedText, outputTokens: u.outputText,
    inputAudioTokens: u.inputAudio, cachedAudioTokens: u.cachedAudio, outputAudioTokens: u.outputAudio, cost, currency,
  };
};
