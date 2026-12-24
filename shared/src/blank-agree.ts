// T112: agreement, leading "oh", and refusal helpers for missing-letter blank replies. Pure.
import { isZh, type BlankSets } from './blank-parse';
import { EN_AGREE_WORDS, EN_LEAD_PHRASES, EN_TAIL_PHRASES, HESITATION_RE, isZhFraming, ZH_ASKS_RE, ZH_YES_RE } from './blank-words';

const EN_AGREE_FRAMES: readonly (readonly string[])[] = [
  ['the', 'answer', 'is'], ['my', 'answer', 'is'], ['the', 'letter', 'is'],
  ['the', 'letter'], ['a', 'letter'], ['letter'],
  ['i', 'mean'], ['i', 'meant'], ['i', 'said'],
  ['that', 'is'], ["that's"], ['it', 'is'], ["it's"], ['i', 'do'],
  ['thank', 'you'], ['thanks'], ['please'], ['teacher'],
];
const ZH_AGREE_FRAMES: ReadonlySet<string> = new Set([
  '老师', '喵老师', '啊', '呀', '字母', '我说', '我说的是', '答案是',
]);

export const missingHasO = (sets: BlankSets): boolean =>
  [...sets.missingLetters].some((m) => m.includes('o'));

export const blankHasAgree = (sets: BlankSets): boolean =>
  [...sets.wholeSpellings].some((w) => EN_AGREE_WORDS.has(w));

const isAgreeTok = (tok: string): boolean => EN_AGREE_WORDS.has(tok) || ZH_YES_RE.test(tok);

const isHesitationAh = (xs: readonly string[]): boolean =>
  xs.includes('嗯') && xs.some((t) => /^[啊哦]+$/.test(t));

const trimLeadingOh = (xs: readonly string[]): readonly string[] => {
  if (xs.length <= 1 || !xs.slice(1).some(isAgreeTok)) return xs;
  if (xs[0] === 'oh' || (xs[0] === 'o' && xs[1] !== 'o')) return trimLeadingOh(xs.slice(1));
  if (HESITATION_RE.test(xs[0]!)) return [xs[0]!, ...trimLeadingOh(xs.slice(1))];
  return xs;
};

const isBetweenAgrees = (xs: readonly string[], i: number): boolean =>
  xs[i] === 'oh' && i > 0 && i < xs.length - 1 && isAgreeTok(xs[i - 1]!) && isAgreeTok(xs[i + 1]!);

const dropOh = (tokens: readonly string[], sets: BlankSets): readonly string[] => {
  if (missingHasO(sets)) return tokens;
  const lead = trimLeadingOh(tokens);
  return lead.filter((_, i) => !isBetweenAgrees(lead, i));
};

const stripAgreeOnly = (toks: readonly string[]): readonly string[] => {
  if (!toks.length) return toks;
  const first = toks[0]!;
  if (isAgreeTok(first) || HESITATION_RE.test(first) || ZH_AGREE_FRAMES.has(first)) {
    return stripAgreeOnly(toks.slice(1));
  }
  const lead = EN_AGREE_FRAMES.find((p) => p.length <= toks.length && p.every((w, i) => toks[i] === w));
  return lead ? stripAgreeOnly(toks.slice(lead.length)) : toks;
};

/** True when every token is a yes word or a frame that cannot turn it into a question or doubt. */
export const isAgreementTokens = (tokens: readonly string[], sets: BlankSets): boolean => {
  const clean = dropOh(tokens, sets);
  if (isHesitationAh(clean)) return false;
  return clean.some(isAgreeTok) && stripAgreeOnly(clean).length === 0;
};

const stripAgreeAndFrame = (toks: readonly string[]): readonly string[] => {
  if (!toks.length) return toks;
  const first = toks[0]!;
  if (isAgreeTok(first) || HESITATION_RE.test(first) || (isZh(first) && isZhFraming(first))) {
    return stripAgreeAndFrame(toks.slice(1));
  }
  const phrases = [...EN_LEAD_PHRASES, ...EN_TAIL_PHRASES];
  const lead = phrases.find((p) => p.length <= toks.length && p.every((w, i) => toks[i] === w));
  return lead ? stripAgreeAndFrame(toks.slice(lead.length)) : toks;
};

/** True when every token is agreement or framing (with at least one yes word, not 嗯+啊/哦). */
export const hasYesWithOtherFrame = (tokens: readonly string[], sets: BlankSets): boolean => {
  const clean = dropOh(tokens, sets);
  return !isHesitationAh(clean) && clean.some(isAgreeTok) && stripAgreeAndFrame(clean).length === 0;
};

const ZH_QUESTION_RE = /什么|为什么|怎么|哪|谁|几/;

/** True when any run of consecutive Chinese tokens matches ZH_ASKS_RE (catches split "对 吧" / "对 不 对"). */
export const hasZhAsks = (tokens: readonly string[]): boolean => {
  const runs = tokens.reduce<string[]>((acc, t) => (isZh(t) ? [...acc.slice(0, -1), (acc.at(-1) ?? '') + t] : [...acc, '']), ['']);
  return runs.some((r) => r && ZH_ASKS_RE.test(r));
};

/** True when any Chinese run contains 不/别/没/无 outside 没错, 对不对, 是不是. */
export const hasZhNegation = (zhRuns: readonly string[]): boolean =>
  zhRuns.some((r) => /[不别没无]/.test(r.replace(/没错|对不对|是不是/g, '')));

/** True when a reply contains a question mark, Chinese tag question, or question word. */
export const hasAnyQuestion = (hasQ: boolean, tokens: readonly string[], zhRuns: readonly string[]): boolean =>
  hasQ || hasZhAsks(tokens) || zhRuns.some((r) => ZH_QUESTION_RE.test(r));

/** Remove the tokens of `core` once each in order from `tokens`. */
export const dropSubseq = (tokens: readonly string[], core: readonly string[]): string[] => {
  let j = 0;
  return tokens.filter((t) => (j < core.length && t === core[j] ? (j += 1, false) : true));
};

/** True when all tokens are Chinese framing that together form a tag question (e.g. "对 吧", "对 不 对"). */
export const isZhTagQuestion = (tokens: readonly string[]): boolean => {
  if (!tokens.length || !tokens.every(isZh)) return false;
  const joined = tokens.join('');
  return isZhFraming(joined) && ZH_ASKS_RE.test(joined);
};
