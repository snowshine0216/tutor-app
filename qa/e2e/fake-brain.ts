// Pure: a BrainProvider that answers from scripted replies (qa/fixtures/replies/), for the fake-mode server (QD2).
// A photo matches by exact hash, or by pixel size, because the web app re-encodes photos (web/src/photo.ts).
import { createHash } from 'node:crypto';
import type { BrainProvider, BrainProviderId, CompleteRequest } from '../../backend/src/brain/types';

const customWorksheetReply = (prompt: string): string | undefined => {
  if (!prompt.includes('[Knowledge worksheet]') || prompt.includes('Skill: 移多补少.')) return undefined;
  const count = Number(prompt.match(/^Make (\d+) practice questions/)?.[1] ?? 6);
  const offset = Number(prompt.match(/Worksheet batch (\d+)/)?.[1] ?? 0);
  const difficulty = prompt.match(/Requested difficulty: (\w+)/)?.[1];
  const base = { basic: 1, medium: 3, challenge: 5 }[difficulty ?? ''];
  const items = Array.from({ length: count }, (_, index) => {
    const n = offset + index + 1;
    const q_zh = [`${n}+1=?`, `□+1=${n + 2}`, `小猫有${n}条鱼，又得到1条，一共有几条？`][index % 3];
    return { level: base ? base + index % 2 : index + 1, q_zh, q_en: '', answer: String(n + 1),
      check: { kind: 'arith', expr: `${n}+1` }, choices: [] };
  });
  return JSON.stringify({ items, tip: { zh: '用小球摆出题意，先看数量怎么变。', examples: ['15 + 1 = 16'] } });
};

export type Size = { width: number; height: number };
export type ScriptedReply = { id: string; sha256?: string; size?: Size; promptIncludes?: string; text: string };

const pngSize = (b: Buffer): Size | undefined =>
  b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('ascii', 12, 16) === 'IHDR'
    ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } : undefined;

// Walk JPEG segments to the first start-of-frame marker (C0–CF, except C4 DHT, C8 JPG, CC DAC).
const jpegSize = (b: Buffer): Size | undefined => {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return undefined;
  let i = 2;
  while (i + 9 < b.length && b[i] === 0xff) {
    const marker = b[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return undefined;
};

export const imageSize = (base64: string): Size | undefined => {
  const b = Buffer.from(base64, 'base64');
  return pngSize(b) ?? jpegSize(b);
};
export const sha256Of = (base64: string): string => createHash('sha256').update(Buffer.from(base64, 'base64')).digest('hex');

const sameSize = (a: Size | undefined, b: Size | undefined) => !!a && !!b && a.width === b.width && a.height === b.height;

const pick = (replies: readonly ScriptedReply[], req: CompleteRequest): ScriptedReply | undefined => {
  const photos = (req.images ?? []).map((i) => ({ sha: sha256Of(i.base64), size: imageSize(i.base64) }));
  return replies.find((r) => photos.some((p) => r.sha256 === p.sha)) ??
    replies.find((r) => photos.some((p) => sameSize(r.size, p.size))) ??
    (photos.length ? undefined : replies.find((r) => r.promptIncludes !== undefined && req.prompt.includes(r.promptIncludes)));
};

const describeRequest = (req: CompleteRequest) => {
  const photos = (req.images ?? []).map((i) => { const s = imageSize(i.base64); return s ? `${s.width}×${s.height}` : 'unknown size'; });
  return photos.length ? `photo ${photos.join(', ')}` : `prompt "${req.prompt.slice(0, 40)}…"`;
};

// One per provider id, so a settings change (Qwen ↔ DeepSeek) shows up in the trace as fake-qwen / fake-deepseek.
export const scriptedBrain = (replies: readonly ScriptedReply[], id: BrainProviderId = 'qwen'): BrainProvider & { calls: CompleteRequest[] } => {
  const calls: CompleteRequest[] = [];
  return {
    id, model: `fake-${id}`, calls,
    complete: async (req) => {
      calls.push(req);
      const custom = customWorksheetReply(req.prompt);
      if (custom) return { text: custom, usage: { inputTokens: 1200, cachedInputTokens: 0, outputTokens: 300 }, latencyMs: 5 };
      const r = pick(replies, req);
      if (!r) throw new Error(`no scripted reply for ${describeRequest(req)}; add one to qa/fixtures/replies/`);
      return { text: r.text, usage: { inputTokens: 1200, cachedInputTokens: 0, outputTokens: 300 }, latencyMs: 5 };
    },
  };
};
