import type { BrainProvider } from '../../../../backend/src/brain/types';
import type { LongPageSheetDef } from './types';

export const sheetReplyText = (sheet: LongPageSheetDef): string => JSON.stringify({
  subject: sheet.subject,
  visibleLabels: sheet.cases.map((c) => c.label),
  points: [],
  questions: sheet.cases.map((c) => ({
    label: c.label,
    kind: c.kind,
    sentence: c.sentence,
    options: c.options,
    keywords: [],
    parts: [],
    meaning: '这题在问什么。',
    prompt: '你想怎么答？',
    answer: c.answer,
    check: c.check,
  })),
});

export const scriptedLongPageProvider = (sheets: readonly LongPageSheetDef[], finishReason = 'stop'): BrainProvider => {
  const byId = new Map(sheets.map((s) => [s.id, s]));
  return {
    id: 'qwen', model: 'qwen3.8-flash',
    complete: async (req) => {
      const sheetId = Buffer.from(req.images?.[0]?.base64 ?? '', 'base64').toString('utf8');
      const sheet = byId.get(sheetId);
      if (!sheet) throw new Error(`unexpected long-page sheet: ${sheetId}`);
      return {
        text: sheetReplyText(sheet),
        finishReason,
        latencyMs: 123,
        usage: { inputTokens: 1500, cachedInputTokens: 0, outputTokens: sheet.cases.length * 270, reasoningTokens: 400 },
      };
    },
  };
};
