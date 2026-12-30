import type { BrainProvider, CompleteRequest } from '../../../../backend/src/brain/types';
import type { UnderstandSheetDef } from './types';

const usage = { inputTokens: 20, outputTokens: 20, cachedInputTokens: 0 };

const photoReply = (sheet: UnderstandSheetDef) => JSON.stringify({
  visibleLabels: sheet.cases.map((_, i) => String(i + 1)),
  subject: sheet.subject,
  points: [],
  questions: sheet.cases.map((c, i) => ({
    label: String(i + 1),
    kind: c.options.length ? 'choose' : 'fill',
    sentence: c.sentence,
    options: c.options,
    keywords: c.keywords,
    parts: c.parts,
    meaning: c.meaning,
    prompt: '你能试试吗？',
    answer: c.answer,
    accepted: [],
    evidence: '',
    check: c.check,
  })),
});

const saidOf = (prompt: string) => {
  const hit = prompt.match(/孩子的话：(.+)$/m);
  return hit ? JSON.parse(hit[1]) as string : '';
};

const partsOf = (prompt: string) => {
  const hit = prompt.match(/部分：(.+)$/m);
  return hit ? JSON.parse(hit[1]) as { id: string; text: string }[] : [];
};

const compareReply = (prompt: string) => {
  const said = saidOf(prompt);
  const parts = partsOf(prompt);
  const present = parts.filter((p) => said.includes(p.text)).map((p) => p.id);
  const missing = parts.filter((p) => !present.includes(p.id)).map((p) => p.id);
  return JSON.stringify({ present, missing, unsure: false });
};

export const scriptedUnderstandProvider = (sheets: readonly UnderstandSheetDef[]): BrainProvider => {
  const photos = new Map(sheets.map((s) => [s.id, photoReply(s)]));
  let photoAt = 0;
  return {
    id: 'qwen', model: 'qwen3.8-flash',
    complete: async (req: CompleteRequest) => {
      if (req.images?.length) {
        const sheet = sheets[photoAt++]!;
        return { text: photos.get(sheet.id)!, latencyMs: 5, usage };
      }
      if (req.prompt.includes('比较孩子的话')) return { text: compareReply(req.prompt), latencyMs: 3, usage };
      return { text: JSON.stringify({ line: '这个词在这题里就是这个意思。' }), latencyMs: 3, usage };
    },
  };
};
