// T112: agreement, leading "oh", and refusal helpers for missing-letter blank replies. Pure.
import { isZh, type BlankSets } from './blank-parse';
import { EN_AGREE_WORDS, EN_LEAD_PHRASES, EN_TAIL_PHRASES, HESITATION_RE, ZH_FRAMING_RE, ZH_YES_RE } from './blank-words';

export const missingHasO = (sets: BlankSets): boolean =>
  [...sets.missingLetters].some((m) => m.includes('o'));

export const blankHasAgree = (sets: BlankSets): boolean =>
  [...sets.wholeSpellings].some((w) => EN_AGREE_WORDS.has(w));

const isAgreeTok = (tok: string): boolean => EN_AGREE_WORDS.has(tok) || ZH_YES_RE.test(tok);

const trimLeadingOh = (xs: readonly string[]): readonly string[] => {
  if (xs.length <= 1 || !xs.slice(1).some(isAgreeTok)) return xs;
  if (xs[0] === 'oh' || xs[0] === 'o') return trimLeadingOh(xs.slice(1));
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

const stripAgreeFrame = (toks: readonly string[]): readonly string[] => {
  if (!toks.length) return toks;
  const first = toks[0]!;
  if (isAgreeTok(first) || HESITATION_RE.test(first) || (isZh(first) && ZH_FRAMING_RE.test(first))) {
    return stripAgreeFrame(toks.slice(1));
  }
  const phrases = [...EN_LEAD_PHRASES, ...EN_TAIL_PHRASES];
  const lead = phrases.find((p) => p.length <= toks.length && p.every((w, i) => toks[i] === w));
  return lead ? stripAgreeFrame(toks.slice(lead.length)) : toks;
};

/** True when every token is agreement or framing (with "oh" ignored unless O is missing). */
export const isAgreementTokens = (tokens: readonly string[], sets: BlankSets): boolean => {
  const clean = dropOh(tokens, sets);
  if (clean.includes('嗯') && clean.some((t) => /^[啊哦]+$/.test(t))) return false;
  return clean.some(isAgreeTok) && stripAgreeFrame(clean).length === 0;
};
