// What the checker reads out of a non-letter fill-in reply that matches no accepted answer. Pure.
import type { ReadingAnswerSpec } from './reading-check';
import { norm } from './verify';

type Fill = Extract<ReadingAnswerSpec, { kind: 'english-fill' }>;
type Wrong = { candidate: string; uncertain: boolean } | null;

const CJK = /[\u4e00-\u9fff]/;
const FILLER_WORDS = new Set([
  'um', 'uh', 'hmm', 'hm', 'er', 'ah', 'oh', 'wait', 'hello', 'hi', 'sorry',
  'ok', 'okay', 'please', 'thanks', 'next', 'next one', 'skip',
  'yes', 'yeah', 'yep', 'yup', 'no', 'nope', 'nah', 'sure', 'go on', 'continue',
  'got it', 'understand', 'i understand', 'not yet',
]);

const HOMOPHONES = new Set(['pea', 'pee', 'bee', 'bea', 'see', 'sea', 'tea', 'tee', 'jay', 'kay', 'queue', 'cue', 'why', 'eye', 'oh', 'you', 'are']);

const ZH_LEAD = ['喵老师', '老师', '嗯+', '哦+', '啊+', '那个', '我觉得', '我觉着', '我想', '应该', '可能', '答案', '这里', '这个空',
  '这个单词', '这个', '这题', '可以', '我选', '我填', '我写', '选', '填', '写', '缺', '少了', '是', '字母', '单词'];
const ZH_TAIL = ['对吗', '对不对', '对吧', '行吗', '可以吗', '好吗', '吗', '吧', '呀', '呢', '啊', '哦', '了', '[？?。！!]'];
const EN_LEAD = ["i think it'?s", 'i think', 'is it', 'is the answer', 'my answer is', 'the answer is', 'it is', "it'?s",
  'should it be', 'the letter', 'letter'];
const EN_TAIL = ['right', 'correct', 'is that right', 'is it right', 'please'];

const CHECKER_FRAMES = [
  new RegExp(`^(?:(?:${ZH_LEAD.join('|')})[，,、\\s]*)+`, 'g'),
  new RegExp(`(?:[，,、\\s]*(?:${ZH_TAIL.join('|')}))+$`, 'g'),
  new RegExp(`^(?:(?:${EN_LEAD.join('|')})\\s+)+`, 'i'),
  new RegExp(`(?:[,\\s]+(?:${EN_TAIL.join('|')})\\??)+$`, 'i'),
] as const;

export const collapseSpacedLetters = (s: string, allowPair = false): string => {
  const collapsed = s.replace(/\b([a-zA-Z])(?:[\s,，\-]+([a-zA-Z])){2,}\b/g, (m) => m.replace(/[^a-zA-Z]/g, ''));
  if (allowPair && /^[a-zA-Z][\s,，\-]+[a-zA-Z]$/.test(collapsed.trim())) {
    return collapsed.replace(/[^a-zA-Z]/g, '');
  }
  return collapsed;
};

export const stripFraming = (said: string): { core: string; explicitFrame: boolean } => {
  const s = CHECKER_FRAMES.reduce((t, frame) => t.replace(frame, ''), said.trim()).trim();
  return { core: s, explicitFrame: s !== said.trim() };
};

const isFiller = (spec: Fill, s: string) => FILLER_WORDS.has(s) && !spec.accepted.some((a) => /^(?:yes|no)$/i.test(a.trim()));

const framedEnglish = (spec: Fill, said: string, framed: boolean): Wrong => {
  const found = said.match(/[a-zA-Z][a-zA-Z']*(?:\s+[a-zA-Z][a-zA-Z']*){0,5}/g) ?? [];
  const usable = found.filter((t) => !isFiller(spec, t.toLowerCase()));
  if (usable.length !== 1 || !usable[0] || !framed) return null;
  const c = usable[0].trim();
  return { candidate: c, uncertain: spec.mode === 'missing-letters' && HOMOPHONES.has(c.toLowerCase()) };
};

const unsure = (spec: Fill, candidate: string, name: boolean, framed: boolean): boolean => {
  const words = candidate.split(/\s+/);
  if (spec.mode === 'missing-letters') return name || (!(words.length === 1 && /^[a-zA-Z]+$/.test(candidate)) && !framed);
  return spec.mode === 'word' && words.length > 2 && !framed;
};

export const extractWrongFillCandidate = (spec: Fill, said: string): Wrong => {
  const allowPair = spec.mode === 'missing-letters';
  const { core: rawCore, explicitFrame } = stripFraming(said);
  const collapsed = collapseSpacedLetters(rawCore, allowPair);
  const cleaned = collapsed.replace(/^(?:a|an|the)\s+/i, '').trim();
  if (!cleaned || CJK.test(cleaned)) return framedEnglish(spec, collapseSpacedLetters(said, allowPair), explicitFrame);
  const low = norm(cleaned);
  if (isFiller(spec, low)) return null;
  if (!/[a-zA-Z]/.test(cleaned) || cleaned.split(/\s+/).length > 6) return null;
  return { candidate: cleaned, uncertain: unsure(spec, cleaned, HOMOPHONES.has(low), explicitFrame) };
};
