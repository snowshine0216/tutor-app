// Pure: a BrainProvider that answers from scripted replies (qa/fixtures/replies/), for the fake-mode server (QD2).
// A photo matches by exact hash, or by pixel size, because the web app re-encodes photos (web/src/photo.ts).
import { createHash } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import type { BrainProvider, BrainProviderId, CompleteRequest } from '../../backend/src/brain/types';

const ENGLISH_POOL = [
  { q_en: 'Fill in the blank: I eat ___ for breakfast.', answer: 'bread', choices: [], hint_en: 'Think of a warm bakery food.' },
  { q_en: 'A: What do you want for lunch?\nB: I want some ___.', answer: 'salad', choices: ['salad', 'car', 'robot'], hint_en: 'Pick a food word.' },
  { q_en: 'Amy has an orange in her bag. She eats it at school.\nWhat does Amy eat at school?', answer: 'orange', choices: [], hint_en: 'Read the first sentence again.' },
  { q_en: 'Write the missing letter: d __ mplings', answer: 'u', choices: [], hint_en: 'Say the word slowly.' },
  { q_en: 'Fill in the blank: The boy plays with his red ___.', answer: 'car', choices: ['car', 'bread', 'salad'], hint_en: 'It has four wheels.' },
  { q_en: 'A: What is your favorite toy?\nB: My favorite toy is a ___.', answer: 'robot', choices: [], hint_en: 'Name one toy from the list.' },
  { q_en: 'Ben has a blue plane and a small doll. He flies the plane in the park.\nWhere does Ben fly the plane?', answer: 'in the park', choices: ['in the park', 'in a bowl', 'on bread'], hint_en: 'Check the second sentence.' },
  { q_en: 'Write the missing letter: c __ r', answer: 'a', choices: [], hint_en: 'Listen to the vowel sound.' },
] as const;

const customWorksheetReply = (prompt: string): string | undefined => {
  if (!prompt.includes('[Knowledge worksheet]') || prompt.includes('Skill: 移多补少.')) return undefined;
  const count = Number(prompt.match(/^Make (\d+) practice questions/)?.[1] ?? 6);
  const offset = Number(prompt.match(/Worksheet batch (\d+)/)?.[1] ?? 0);
  const difficulty = prompt.match(/Requested difficulty: (\w+)/)?.[1];
  const base = { basic: 1, medium: 3, challenge: 5 }[difficulty ?? ''];
  if (prompt.includes('Subject: english.')) {
    const items = Array.from({ length: count }, (_, index) => {
      const tpl = ENGLISH_POOL[(offset + index) % ENGLISH_POOL.length];
      const suffix = offset + index >= ENGLISH_POOL.length ? ` (${offset + index + 1})` : '';
      return {
        level: base ? base + (index % 2) : Math.min(6, Math.floor(((offset + index) * 6) / Math.max(count, 6)) + 1),
        q_zh: '',
        q_en: `${tpl.q_en}${suffix}`,
        answer: tpl.answer,
        check: { kind: 'none' },
        choices: [...tpl.choices],
        hint_zh: '',
        hint_en: tpl.hint_en,
      };
    });
    return JSON.stringify({ items, tip: { zh: 'Read each sentence carefully before answering.', examples: ['This is a car.'] } });
  }
  const items = Array.from({ length: count }, (_, index) => {
    const n = offset + index + 1;
    const q_zh = [`${n}+1=?`, `□+1=${n + 2}`, `小猫有${n}条鱼，又得到1条，一共有几条？`][index % 3];
    return { level: base ? base + index % 2 : index + 1, q_zh, q_en: '', answer: String(n + 1),
      check: { kind: 'arith', expr: `${n}+1` }, choices: [] };
  });
  return JSON.stringify({ items, tip: { zh: '用小球摆出题意，先看数量怎么变。', examples: ['15 + 1 = 16'] } });
};

export type Size = { width: number; height: number };
export type ScriptedReply = { id: string; sha256?: string; size?: Size; promptIncludes?: string | string[]; text: string; delayMs?: number };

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
    (photos.length ? undefined : replies.find((r) => r.promptIncludes !== undefined && [r.promptIncludes].flat().every(part => req.prompt.includes(part))));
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
      if (r.delayMs) await setTimeout(r.delayMs, undefined, { signal: req.signal });
      return { text: r.text, usage: { inputTokens: 1200, cachedInputTokens: 0, outputTokens: 300 }, latencyMs: 5 };
    },
  };
};
