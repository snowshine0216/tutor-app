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

const fieldOf = (prompt: string, label: string) => {
  const hit = prompt.match(new RegExp(`^${label}：(.+)$`, 'm'));
  return hit ? JSON.parse(hit[1]) as string : '';
};

const chatReply = (prompt: string, seq: number): string => {
  const said = fieldOf(prompt, '她刚说');
  const meaning = fieldOf(prompt, '整题意思');
  if (prompt.includes('这次必须完整说出整道题的意思')) {
    return JSON.stringify({ say: `${meaning} 我们一句一句看就好。` });
  }
  if (prompt.includes('更简单的话')) {
    return JSON.stringify({ say: `没关系，我们换个更简单的说法来看第 ${seq} 句。` });
  }
  if (/你好/.test(said)) return JSON.stringify({ say: `你好呀！我们先慢慢读第 ${seq} 个提示。` });
  if (/fly.*(?:什么意思|mean)/i.test(said)) {
    return JSON.stringify({ say: seq % 2 ? 'fly 就是飞的意思。' : 'fly 表示飞，比如小鸟飞起来。' });
  }
  if (/答案/.test(said)) return JSON.stringify({ say: `我们一起一步步看，先不直接看结果（第 ${seq} 条提示）。` });
  if (prompt.includes('She ___ my teacher.')) {
    return JSON.stringify({ say: `This is a sentence about a teacher. Look at who She refers to (${seq}).` });
  }
  return JSON.stringify({ say: `关于你问的「${said.slice(0, 12)}」，我们先从关键词入手（第 ${seq} 步）。` });
};

export const scriptedUnderstandProvider = (sheets: readonly UnderstandSheetDef[]): BrainProvider => {
  const photos = new Map(sheets.map((s) => [s.id, photoReply(s)]));
  let photoAt = 0;
  let chatAt = 0;
  return {
    id: 'qwen', model: 'qwen3.8-flash',
    complete: async (req: CompleteRequest) => {
      if (req.images?.length) {
        const sheet = sheets[photoAt++]!;
        return { text: photos.get(sheet.id)!, latencyMs: 5, usage };
      }
      chatAt += 1;
      return { text: chatReply(req.prompt, chatAt), latencyMs: 3, usage };
    },
  };
};
