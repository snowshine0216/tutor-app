// One ledger row per Seeduplex response.done, priced by the voice cost engine (CNY).
import type { UsageRow } from '../usage/ledger';
import { voiceCost } from '../usage/cost';
import type { VoiceUsage } from './seeduplex/events';

export const voiceRow = (
  u: VoiceUsage,
  m: {
    model: string; purpose: string; ref?: string; worksheetId?: string; now: Date;
    latencyMs?: number; reply?: string; turns?: Array<{ who: 'child' | 'tutor'; text: string }>;
  },
): UsageRow => {
  const { cost, currency } = voiceCost(u);
  const meta = {
    ...(m.reply !== undefined ? { reply: m.reply } : {}),
    ...(m.turns?.length ? { turns: m.turns } : {}),
    ...(m.worksheetId ? { worksheetId: m.worksheetId } : {}),
  };
  return {
    ts: m.now.getTime(), kind: 'voice', provider: 'doubao', model: m.model, purpose: m.purpose, ref: m.ref, ok: true, latencyMs: m.latencyMs,
    inputTokens: u.inputText, cachedInputTokens: u.cachedText, outputTokens: u.outputText,
    inputAudioTokens: u.inputAudio, cachedAudioTokens: u.cachedAudio, outputAudioTokens: u.outputAudio, cost, currency,
    ...(Object.keys(meta).length ? { meta } : {}),
  };
};
