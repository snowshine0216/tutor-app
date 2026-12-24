// T112: origin/main missing-letters spec builder for blanks that are not letter blanks. Pure.
import { EN_LEAD_PHRASES, EN_TAIL_PHRASES, EN_YES_WORDS, HESITATION_RE, ZH_YES_RE } from './blank-words';
import type { ReadingAnswerSpec } from './reading-check';
import { extractWrongFillCandidate } from './reading-fill-wrong';
import { norm } from './verify';

type MainSpec =
  | { kind: 'english-fill'; mode: 'missing-letters'; answer: string; accepted: string[]; pattern: string; evidence?: string }
  | { kind: 'unresolved' };

type FillSpec = Extract<ReadingAnswerSpec, { kind: 'english-fill' }>;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cleanAz = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

const uniqueNorm = (xs: readonly string[]): string[] => {
  const seen = new Set<string>();
  return xs.reduce<string[]>((acc, x) => {
    const t = x.trim();
    const k = norm(t);
    if (!k || seen.has(k)) return acc;
    seen.add(k);
    return [...acc, t];
  }, []);
};

const matchAccepted = (answer: string, a: string, b: string, extra: readonly string[]): string[] =>
  uniqueNorm([answer, a, b, ...extra.filter((e) => { const ec = cleanAz(e); return ec === a || ec === b; })]);

const resolveFull = (pattern: string, clean: string): { a: string; b: string } | null => {
  const re = new RegExp(`^${escape(pattern.toLowerCase()).replace(/(_)+/g, '([a-z]+)')}$`);
  const hit = clean.match(re);
  if (!hit) return null;
  const missing = hit.slice(1).join('');
  return missing && missing.length <= 8 ? { a: clean, b: missing } : null;
};

const resolveGaps = (pattern: string, clean: string): { a: string; b: string } | null => {
  const gapCount = (pattern.match(/_+/g) ?? []).length;
  if (gapCount === 1 && /^[a-z]{1,4}$/.test(clean)) {
    return { a: clean, b: pattern.toLowerCase().replace(/_+/, clean) };
  }
  if (gapCount > 1 && clean.length === gapCount && /^[a-z]+$/.test(clean)) {
    let i = 0;
    return { a: clean, b: pattern.toLowerCase().replace(/_+/g, () => clean[i++] ?? '') };
  }
  return null;
};

/** Build origin/main's missing-letters spec (accepted list without T112 split readings). */
export const mainMissingSpec = (
  pattern: string, answer: string, evidence: string, extra: readonly string[],
  contradicts: (ev: string, full: string, pat: string, miss: string) => boolean,
): MainSpec => {
  const clean = cleanAz(answer);
  const full = resolveFull(pattern, clean);
  const hit = full ?? resolveGaps(pattern, clean);
  if (!hit) return { kind: 'unresolved' };
  const [fullWord, missing] = full ? [hit.a, hit.b] : [hit.b, hit.a];
  if (contradicts(evidence, fullWord, pattern, missing)) return { kind: 'unresolved' };
  const accepted = matchAccepted(answer, hit.a, hit.b, extra);
  return { kind: 'english-fill', mode: 'missing-letters', answer, accepted, pattern, ...(evidence ? { evidence } : {}) };
};

const isMainEdge = (tok: string): boolean =>
  HESITATION_RE.test(tok) || EN_YES_WORDS.has(tok) || ZH_YES_RE.test(tok) || tok === '老师';

const splitMainTokens = (text: string): string[] => text
  .toLowerCase()
  .replace(/’/g, "'")
  .replace(/(\p{Script=Han}+)/gu, ' $1 ')
  .replace(/[^\p{L}\p{N}']+/gu, ' ')
  .trim()
  .split(/\s+/)
  .filter(Boolean);

/** Drop leading and trailing hesitation, yes words and 老师, reporting whether any edge was dropped. */
const trimMainInfo = (text: string): { text: string; trimmed: boolean } => {
  const tokens = splitMainTokens(text);
  let lo = 0;
  let hi = tokens.length;
  while (lo + 1 < hi && isMainEdge(tokens[lo]!)) lo += 1;
  while (hi - 1 > lo && isMainEdge(tokens[hi - 1]!)) hi -= 1;
  return { text: tokens.slice(lo, hi).join(' '), trimmed: lo > 0 || hi < tokens.length };
};

/** Drop leading and trailing hesitation, yes words and 老师 using the existing token lists. */
export const trimMainEdges = (text: string): string => trimMainInfo(text).text;

const EN_FRAME_PHRASES: readonly (readonly string[])[] = [...EN_LEAD_PHRASES, ...EN_TAIL_PHRASES];

const matchPhrase = (tokens: readonly string[], at: number): number =>
  EN_FRAME_PHRASES.reduce((best, p) => (
    p.length > best && p.every((w, i) => tokens[at + i] === w) ? p.length : best
  ), 0);

const isOnlyFraming = (text: string): boolean => {
  const tokens = splitMainTokens(text);
  const reach = new Uint8Array(tokens.length + 1);
  reach[0] = 1;
  for (let i = 0; i < tokens.length; i++) {
    if (!reach[i]) continue;
    if (isMainEdge(tokens[i]!)) reach[i + 1] = 1;
    const step = matchPhrase(tokens, i);
    if (step) reach[i + step] = 1;
  }
  return reach[tokens.length] === 1;
};

/** Ask to confirm trimmed hedged/yes/老师-framed or single-letter wrong replies on contraction blanks. */
export const mainWrongConfirm = (
  spec: FillSpec,
  trimmed: string,
  alreadyRight: boolean,
): { kind: 'confirm'; reason: 'uncertain'; candidate: string } | null => {
  if (alreadyRight) return null;
  const edge = trimMainInfo(trimmed);
  const wrong = extractWrongFillCandidate(spec, edge.text);
  if (!wrong) return null;
  const single = /^[a-z]$/i.test(wrong.candidate);
  if (!edge.trimmed && !single) return null;
  if (edge.trimmed && isOnlyFraming(wrong.candidate)) return null;
  return { kind: 'confirm', reason: 'uncertain', candidate: wrong.candidate };
};
