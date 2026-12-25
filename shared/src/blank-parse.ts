// T112: tokenization and edge-stripping helpers for blank-reply.ts. Linear in reply length. Pure.
import type { BlankReading } from './blank-fills';
import {
  EN_LEAD_NAV, EN_LEAD_NO, EN_LEAD_PHRASES, EN_NO_WORDS, EN_REFUSAL_WORDS, EN_RIGHT_LEADS,
  EN_TAIL_PHRASES, EN_YES_WORDS, HESITATION_RE, isZhFraming, letterOf, QUESTION_MARK_RE,
  ZH_NO_RE, ZH_REFUSAL_RE, ZH_YES_RE,
} from './blank-words';

export type BlankInfo = {
  sentence?: string;
  answer: string;
  accepted: readonly string[];
  readings?: readonly BlankReading[];
  typed?: boolean; // typed answers keep the plain reader: the answer format is for speech only
};

export type Parsed = {
  raw: string;
  hasQ: boolean;
  tokens: readonly string[];
  zhRuns: readonly string[];
  hasHesitation: boolean;
  hasRefusal: boolean;
  hasLeadingNo: boolean;
  hasLeadingYes: boolean;
  hasTrailingYes: boolean;
  hasFraming: boolean;
  core: readonly string[];
  size: number;
};

export type BlankSets = {
  readings: readonly BlankReading[];
  missingLetters: ReadonlySet<string>;
  wholeSpellings: ReadonlySet<string>;
  plainRight: ReadonlySet<string>;
  maxSpellLen: number;
};

type EdgeState = {
  lo: number;
  hi: number;
  hasHesitation: boolean;
  hasFraming: boolean;
  hasLeadingYes: boolean;
  hasLeadingNo: boolean;
  hasTrailingYes: boolean;
};

export const norm = (s: string) =>
  s.toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9'\s-]+/g, ' ').replace(/\s+/g, ' ').trim();

export const isZh = (tok: string): boolean => /\p{Script=Han}/u.test(tok);

const isZhFramingOnly = (tok: string): boolean =>
  isZh(tok) && isZhFraming(tok) && !ZH_YES_RE.test(tok) && !ZH_NO_RE.test(tok);

export const isFiller = (tok: string): boolean => HESITATION_RE.test(tok) || isZhFramingOnly(tok);

const expandDouble = (tokens: readonly string[]): string[] => {
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    const next = tokens[i + 1];
    if (tok === 'double' && next && (next === 'u' || next === 'you')) { out.push('double-u'); i++; continue; }
    if (tok === 'double' && next && letterOf(next)) { out.push(next, next); i++; continue; }
    out.push(tok);
  }
  return out;
};

const keepUhHuhHyphen = (said: string, match: string, at: number): string =>
  (/uh-huh/i.test(said.slice(Math.max(0, at - 2), at + 4)) ? match : ' ');

const tokenize = (said: string): string[] => {
  const spaced = said.toLowerCase().replace(/’/g, "'")
    .replace(/[-‐-―]+/g, (m, at: number) => keepUhHuhHyphen(said, m, at))
    .replace(/([a-z0-9']+)/g, ' $1 ')
    .replace(/(\p{Script=Han}+)/gu, ' $1 ')
    .replace(/[^\p{L}\p{N}'-]+/gu, ' ')
    .trim();
  return expandDouble(spaced ? spaced.split(/\s+/).filter(Boolean) : []);
};

const matchPrefix = (tokens: readonly string[], lo: number, hi: number, phrases: readonly (readonly string[])[]): number =>
  phrases.find((p) => lo + p.length <= hi && p.every((w, i) => tokens[lo + i] === w))?.length ?? 0;

const matchSuffix = (tokens: readonly string[], lo: number, hi: number, phrases: readonly (readonly string[])[]): number =>
  phrases.find((p) => hi - p.length >= lo && p.every((w, i) => tokens[hi - p.length + i] === w))?.length ?? 0;

const stepLeftPhrase = (tokens: readonly string[], s: EdgeState, prot: ReadonlySet<string>, rightMode: boolean): EdgeState | null => {
  const first = tokens[s.lo]!;
  const hasRest = s.lo + 1 < s.hi;
  const noLen = hasRest ? matchPrefix(tokens, s.lo, s.hi, EN_LEAD_NO) : 0;
  if (noLen && !prot.has(first)) return { ...s, lo: s.lo + noLen, hasLeadingNo: true, hasFraming: true };
  const yesLen = hasRest ? matchPrefix(tokens, s.lo, s.hi, EN_LEAD_NAV) : 0;
  if (yesLen && !prot.has(first)) return { ...s, lo: s.lo + yesLen, hasLeadingYes: true, hasFraming: true };
  const leads = rightMode ? [...EN_LEAD_PHRASES, ...EN_RIGHT_LEADS] : EN_LEAD_PHRASES;
  const leadLen = matchPrefix(tokens, s.lo, s.hi, leads);
  const phrase = tokens.slice(s.lo, s.lo + leadLen).join(' ');
  if (leadLen && s.lo + leadLen < s.hi && !prot.has(phrase)) {
    return { ...s, lo: s.lo + leadLen, hasFraming: true };
  }
  return null;
};

const stepLeft = (tokens: readonly string[], s: EdgeState, prot: ReadonlySet<string>, rightMode: boolean): EdgeState | null => {
  const first = tokens[s.lo]!;
  const hasRest = s.lo + 1 < s.hi;
  if (HESITATION_RE.test(first) && !prot.has(first)) return { ...s, lo: s.lo + 1, hasHesitation: true };
  if (isZhFramingOnly(first)) return { ...s, lo: s.lo + 1, hasFraming: true };
  if (hasRest && ZH_YES_RE.test(first) && !prot.has(first)) {
    return { ...s, lo: s.lo + 1, hasLeadingYes: true, hasFraming: true };
  }
  if (hasRest && ZH_NO_RE.test(first)) return { ...s, lo: s.lo + 1, hasLeadingNo: true, hasFraming: true };
  const phraseStep = stepLeftPhrase(tokens, s, prot, rightMode);
  if (phraseStep) return phraseStep;
  if (rightMode && hasRest && first === 'the' && !prot.has('the')) {
    return { ...s, lo: s.lo + 1, hasFraming: true };
  }
  return null;
};

type TailList = readonly (readonly string[])[];

const stepRight = (
  tokens: readonly string[], s: EdgeState, prot: ReadonlySet<string>, tails: TailList, rightMode: boolean,
): EdgeState | null => {
  const last = tokens[s.hi - 1]!;
  if (!rightMode && HESITATION_RE.test(last) && !prot.has(last)) return { ...s, hi: s.hi - 1, hasHesitation: true };
  if (isZh(last) && isZhFraming(last) && !prot.has(last) && !ZH_YES_RE.test(last)) {
    return { ...s, hi: s.hi - 1, hasFraming: true };
  }
  if (!rightMode && s.hi - 1 > s.lo && (EN_YES_WORDS.has(last) || ZH_YES_RE.test(last)) && !prot.has(last)) {
    return { ...s, hi: s.hi - 1, hasTrailingYes: true, hasFraming: true };
  }
  const tailLen = matchSuffix(tokens, s.lo, s.hi, tails);
  const tail = tokens.slice(s.hi - tailLen, s.hi).join(' ');
  if (tailLen && s.hi - tailLen > s.lo && !prot.has(tail)) return { ...s, hi: s.hi - tailLen, hasFraming: true };
  return null;
};

const trimEdges = (tokens: readonly string[], s: EdgeState, prot: ReadonlySet<string>, tails: TailList, rightMode: boolean): EdgeState => {
  if (s.lo >= s.hi) return s;
  const next = stepLeft(tokens, s, prot, rightMode) ?? stepRight(tokens, s, prot, tails, rightMode);
  return next ? trimEdges(tokens, next, prot, tails, rightMode) : s;
};

/** Strip framing, hesitation, yes/no and the given tail phrases from both ends and inner fillers. */
export const stripEdges = (tokens: readonly string[], prot: ReadonlySet<string>, tails: TailList = EN_TAIL_PHRASES, rightMode = false) => {
  const init: EdgeState = {
    lo: 0, hi: tokens.length, hasHesitation: false, hasFraming: false,
    hasLeadingYes: false, hasLeadingNo: false, hasTrailingYes: false,
  };
  const s = trimEdges(tokens, init, prot, tails, rightMode);
  const inner = tokens.slice(s.lo, s.hi);
  const core = rightMode ? inner : inner.filter((t) => !isFiller(t));
  const dropped = core.length < inner.length;
  const hasHesitation = s.hasHesitation || (dropped && inner.some((t) => HESITATION_RE.test(t)));
  const hasFraming = s.hasFraming || (dropped && inner.some((t) => isZh(t) && isFiller(t)));
  return {
    core, hasHesitation, hasFraming,
    hasLeadingYes: s.hasLeadingYes, hasLeadingNo: s.hasLeadingNo, hasTrailingYes: s.hasTrailingYes,
  };
};

export const setsOf = (blank: BlankInfo): BlankSets => {
  const readings = blank.readings ?? [];
  const missingSet = new Set(readings.map((r) => r.missing));
  const cleanKey = blank.answer.toLowerCase().replace(/[^a-z]/g, '');
  const fallbackKeys = cleanKey ? [cleanKey] : [];
  const missingLetters = missingSet.size ? missingSet : new Set(fallbackKeys);
  const wholeSpellings = new Set(readings.flatMap((r) => {
    if (r.word.length <= r.missing.length) return [];
    return /^[ai]$/i.test(r.lead) ? [r.word, r.lead.toLowerCase() + r.word] : [r.word];
  }));
  const allWords = [...readings.map((r) => r.word), ...blank.accepted.map((a) => a.toLowerCase())];
  const plainRight = new Set(allWords.filter((w) => !missingLetters.has(w) || /^[a-z]+$/.test(w)));
  const maxSpellLen = Math.max(0, ...[...wholeSpellings].map((w) => w.length));
  return { readings, missingLetters, wholeSpellings, plainRight, maxSpellLen };
};

export const parseReply = (blank: BlankInfo, sets: BlankSets, said: string): Parsed => {
  const raw = said.trim();
  const tokens = tokenize(raw);
  const zhRuns = raw.match(/\p{Script=Han}+/gu) ?? [];
  const lens = sets.readings.map((r) => r.missing.length).filter((n) => n > 0);
  const fallbackSize = Math.max(1, blank.answer.replace(/[^a-z]/gi, '').length);
  const size = Math.min(...(lens.length ? lens : [fallbackSize]));
  const stripped = stripEdges(tokens, sets.plainRight);
  const enRefusal = tokens.some((t) => EN_REFUSAL_WORDS.has(t) && !sets.plainRight.has(t));
  const hasRefusal = enRefusal || zhRuns.some((r) => ZH_REFUSAL_RE.test(r));
  return { raw, hasQ: QUESTION_MARK_RE.test(raw), tokens, zhRuns, hasRefusal, ...stripped, size };
};

export const isPlainToken = (tok: string): boolean => /^[a-z]$/.test(tok);

export const isSingleNo = (p: Parsed): boolean =>
  p.tokens.length === 1 && (EN_NO_WORDS.has(p.tokens[0]!) || ZH_NO_RE.test(p.tokens[0]!));
