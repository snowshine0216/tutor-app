// T112: checks whether a missing-letter blank reply consists solely of right forms. Pure.
import { isPlainToken, isZh, norm, type BlankInfo, type BlankSets } from './blank-parse';
import { EN_ARTICLES, HESITATION_RE, isLetterName, letterOf, MAX_NON_RIGHT_WORDS, ZH_FRAMING_RE, ZH_YES_RE } from './blank-words';

const EN_POSSESSIVES: ReadonlySet<string> = new Set(['my', 'your', 'his', 'her', 'its', 'our', 'their', 'some']);

const chunkAt = (tokens: readonly string[], start: number, targets: ReadonlySet<string>, maxLen: number) => {
  const limit = Math.min(tokens.length, start + maxLen);
  const step = (i: number, acc: string): { word: string; end: number } | null => {
    const tok = i < limit ? tokens[i]! : '';
    if (!/^[a-z]+$/.test(tok) || acc.length + tok.length > maxLen) return null;
    const next = acc + tok;
    if (i > start && targets.has(next)) return { word: next, end: i + 1 };
    return step(i + 1, next);
  };
  return step(start, '');
};

const spellAt = (tokens: readonly string[], start: number, targets: ReadonlySet<string>, maxLen: number): string | null => {
  const limit = Math.min(tokens.length, start + maxLen);
  const step = (i: number, acc: string): string | null => {
    const ch = i < limit ? letterOf(tokens[i]!) : undefined;
    if (!ch) return null;
    if (targets.has(acc + ch)) return acc + ch;
    return step(i + 1, acc + ch);
  };
  return step(start, '');
};

const stepRightToken = (core: readonly string[], i: number, sets: BlankSets, size: number) => {
  const tok = core[i]!;
  if (sets.wholeSpellings.size && i + 1 < core.length) {
    const chunked = chunkAt(core, i, sets.wholeSpellings, sets.maxSpellLen);
    if (chunked) return { word: chunked.word, next: chunked.end };
    const spelled = spellAt(core, i, sets.wholeSpellings, sets.maxSpellLen);
    if (spelled && (spelled.length >= 2 || isPlainToken(tok))) return { word: spelled, next: i + spelled.length };
  }
  if (sets.missingLetters.has(tok) && !sets.wholeSpellings.has(tok) && isLetterName(tok)) return null;
  if (sets.plainRight.has(tok)) return { word: tok, next: i + 1 };
  if (size > 1 && i + size <= core.length && core.slice(i, i + size).every(isPlainToken)) {
    const joined = core.slice(i, i + size).join('');
    if (sets.missingLetters.has(joined)) return { word: joined, next: i + size };
  }
  return null;
};

const matchAllRight = (core: readonly string[], sets: BlankSets, size: number, i = 0, first: string | null = null): string | null => {
  if (!core.length || core.length > MAX_NON_RIGHT_WORDS) return null;
  if (i >= core.length) return first;
  const hit = stepRightToken(core, i, sets, size);
  return hit ? matchAllRight(core, sets, size, hit.next, first ?? hit.word) : null;
};

export const exactRight = (blank: BlankInfo, core: readonly string[], sets: BlankSets, size: number): string | null => {
  const joined = core.join(' ');
  const exact = blank.accepted.find((a) => norm(a) === joined);
  const allowedName = !isLetterName(joined) || sets.wholeSpellings.has(joined) || (size > 1 && sets.missingLetters.has(joined));
  if (exact && allowedName) return exact;
  return matchAllRight(core, sets, size);
};

const tryRight = (blank: BlankInfo, core: readonly string[], sets: BlankSets, size: number): string | null => {
  const hit = exactRight(blank, core, sets, size);
  if (hit || core.length <= 1) return hit;
  if (EN_ARTICLES.has(core[0]!) || core[0] === 'oh') return tryRight(blank, core.slice(1), sets, size);
  const restIsWhole = sets.wholeSpellings.has(core.slice(1).join(' '));
  return EN_POSSESSIVES.has(core[0]!) && restIsWhole ? tryRight(blank, core.slice(1), sets, size) : null;
};

const afterLastZhFraming = (tokens: readonly string[]): readonly string[] => {
  const isFrame = (t: string) => isZh(t) && (ZH_FRAMING_RE.test(t) || ZH_YES_RE.test(t));
  const idx = tokens.reduce((last, t, i) => (isFrame(t) ? i : last), -1);
  return idx >= 0 && idx + 1 < tokens.length ? tokens.slice(idx + 1) : [];
};

const canDropTailForRight = (xs: readonly string[], sets: BlankSets, hasO: boolean): boolean => {
  const last = xs[xs.length - 1]!;
  if (last === 'oh') return !hasO || sets.wholeSpellings.has(xs.slice(0, -1).join(' '));
  return !hasO && HESITATION_RE.test(last) && !sets.plainRight.has(last);
};

const tryTrimRight = (blank: BlankInfo, xs: readonly string[], sets: BlankSets, size: number, hasO: boolean): string | null => {
  const hit = tryRight(blank, xs, sets, size);
  if (hit) return hit;
  if (xs.length <= 1 || !canDropTailForRight(xs, sets, hasO)) return null;
  return tryTrimRight(blank, xs.slice(0, -1), sets, size, hasO);
};

/** Try matching a reply as only right forms across stripped core, raw right edges, and post-Chinese framing. */
export const findRight = (
  blank: BlankInfo,
  rightCore: readonly string[],
  rawRight: readonly string[],
  sets: BlankSets,
  size: number,
  hasO: boolean,
): string | null =>
  tryRight(blank, rightCore, sets, size)
  ?? tryTrimRight(blank, rawRight, sets, size, hasO)
  ?? tryRight(blank, afterLastZhFraming(rawRight), sets, size);
