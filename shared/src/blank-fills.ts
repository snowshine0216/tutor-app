// T112: what counts as right in a missing-letter blank, and which blanks are letter blanks. Pure.
import type { KeyedReading, ReadingAnswerSpec } from './reading-check';

export type BlankReading = { pattern: string; word: string; missing: string; lead: string; trail: string };
export type MissingLetters = Extract<ReadingAnswerSpec, { kind: 'english-fill' }>;
type BlankFills = { readings: BlankReading[]; accepted: string[]; pattern: string };
type RawReading = { pattern: string; lead: string; trail: string };
type Run = { leads: readonly string[]; trail: string; before: string; after: string; contraction: string; rest: string };

const DETERMINED = /(?<![a-z])(?:a|an|the|my|your|his|our|their)$/i;
const SENTENCE_END = /^\s*(?:$|[.,!?;:。，！？；：])/;
const ASKS_AM_I = /(?:^|[^a-z])(?:am|was|(?:are|was)n['’])$/i;
const BE_FOLLOWS = /^\s+(?:is|are)\b/i;
export const ONLY_I_OR_A = /^_*[ia](?:_*[ia])?_*$/i;
const TOUCHING_I_OR_A = /_[ia]{2}|[ia]{2}_|(?<![a-z])[ia]_{1,2}(?!_)|(?<!_)_{1,2}[ia](?![a-z])/i;
const JOINED_LONG = /(?<![a-z])([ia])_{3,}/i;
const BOTH_SIDES = /(?<![a-z])(?:i\s*_{2,}\s*a|a\s*_{2,}\s*i)(?![a-z])/i;

const cleanLetters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
const unique = (xs: readonly string[]): string[] =>
  xs.reduce<string[]>((acc, x) => (x && !acc.some((y) => y.toLowerCase() === x.toLowerCase()) ? [...acc, x] : acc), []);
const inSentence = (sentence: string): boolean => {
  const part = sentence.split(/[.?!:;。！？：；]/).find((s) => s.includes('_')) ?? '';
  return /[a-z]{2,}/i.test(part.slice(part.indexOf('_'))) || BOTH_SIDES.test(part) || (/___/.test(part) && /[a-z]{2,}/i.test(part));
};
const matchesArticleKey = (key: string, ch: string): boolean => (key.length === 1 ? key !== ch : key.length > 1 && key.startsWith(ch));
const isLowerIMask = (pattern: string): boolean => /i/.test(pattern) && !/I/.test(pattern) && !/___/.test(pattern);
const hasMaskedWord = (run: string): boolean => {
  const parts = run.trim().split(/\s+/);
  return parts.some((p) => /[a-z]/i.test(p) && p.includes('_'))
    || (/[a-z]/i.test(run) && (parts.filter((p) => /^[a-z]$/i.test(p)).length >= 2 || parts.filter((p) => /^_+$/.test(p)).length >= 2));
};

const articleMaskIsLetter = (spec: MissingLetters, sentence: string): boolean => {
  const key = cleanLetters(spec.answer);
  if (key.length === 1 && key !== 'i' && key !== 'a') return true;
  const long = JOINED_LONG.exec(sentence);
  if (long) return matchesArticleKey(key, long[1]!.toLowerCase());
  return isLowerIMask(spec.pattern ?? '') || Boolean(spec.readings?.some((r) => r.word === key));
};

/** The spec of a blank that really misses letters of a word; every letter rule starts here. */
export const letterBlank = (q: KeyedReading): MissingLetters | undefined => {
  const spec = q.answerSpec;
  if (spec?.kind !== 'english-fill' || spec.mode !== 'missing-letters') return undefined;
  const sentence = q.sentence ?? '';
  const run = spec.pattern ? runOf(sentence, spec.pattern, spec.answer) : null;
  if (run?.contraction && !hasMaskedWord(run.rest)) return undefined;
  const pattern = run?.contraction ? (spec.pattern ?? '').slice(run.contraction.length) : (spec.pattern ?? '');
  if (!ONLY_I_OR_A.test(pattern) || TOUCHING_I_OR_A.test(sentence)) return spec;
  return !inSentence(sentence) || articleMaskIsLetter({ ...spec, pattern }, sentence) ? spec : undefined;
};

/** How many letters the blank takes; 1 outside missing-letter blanks. */
export const blankSize = (spec: ReadingAnswerSpec | undefined): number => {
  if (spec?.kind !== 'english-fill' || spec.mode !== 'missing-letters') return 1;
  const sizes = spec.readings?.map((r) => r.missing.length).filter((n) => n > 0);
  if (sizes?.length) return Math.min(...sizes);
  return Math.min(...spec.accepted.map((a) => cleanLetters(a).length).filter((n) => n > 0), 1);
};

const leadsOf = (run: string, before: string, keyedWithA: boolean) => {
  const [first = '', second = '', third = ''] = run.split(/\s+/);
  const contraction = /[a-z]['’]$/i.test(before) && /^[a-z]$/i.test(first) ? first : '';
  const rest = contraction ? run.slice(contraction.length).trim() : run;
  const article = /^[aAI]$/;
  const both = keyedWithA || ASKS_AM_I.test(before);
  if (contraction) {
    const withSecond = article.test(second) ? [contraction + second] : [];
    const withBoth = both && second === 'I' && /^a$/i.test(third) ? [first + second + third] : [];
    return { leads: [contraction, ...withSecond, ...withBoth], contraction, rest };
  }
  if (first === 'I' && /^a$/i.test(second) && both) return { leads: ['', first, first + second], contraction, rest };
  return { leads: article.test(first) ? ['', first] : [''], contraction, rest };
};

const runOf = (sentence: string, mask: string, answer: string): Run | null => {
  const chars = mask.split('');
  const pat = chars.map((c, i) => (i === 0 ? c : `${c === '_' && chars[i - 1] === '_' ? '\\s*' : '\\s+'}${c}`)).join('');
  const hit = new RegExp(`(^|[^a-zA-Z_])(${pat})(?![a-zA-Z_])`).exec(sentence);
  if (!hit || (/__/.test(hit[2]!) && !/[^aAI_]/.test(mask))) return null;
  const start = hit.index + hit[1]!.length;
  const trail = /\s[aI]$/.test(hit[2]!) ? mask.slice(-1) : '';
  return { ...leadsOf(hit[2]!, sentence.slice(0, start).trim(), /^\s*an?\s/i.test(answer)), trail, before: sentence.slice(0, start).trim(), after: sentence.slice(start + hit[2]!.length) };
};

const readingsOf = (mask: string, run: Run | null): RawReading[] => {
  const leads = run?.leads ?? [''];
  const trails = run?.trail ? ['', run.trail] : [''];
  return leads.flatMap((lead) => trails.map((trail) => ({ pattern: mask.slice(lead.length, mask.length - trail.length), lead, trail })))
    .filter((r) => /[a-z]/i.test(r.pattern) && r.pattern.includes('_'));
};

const asWord = ({ pattern, lead, trail }: RawReading, key: string, exact: boolean): BlankReading | null => {
  const hit = key.match(new RegExp(`^${pattern.toLowerCase().replace(/_+/g, (g) => (exact && g.length < 3 ? `([a-z]{${g.length}})` : '([a-z]+)'))}$`));
  if (!hit) return null;
  const missing = hit.slice(1).join('');
  return missing.length >= 1 && missing.length <= 8 ? { pattern, word: key, missing, lead, trail } : null;
};

const sliceByLengths = (gaps: readonly string[], key: string): string[] =>
  gaps.map((g, i) => key.slice(gaps.slice(0, i).reduce((s, x) => s + x.length, 0), gaps.slice(0, i).reduce((s, x) => s + x.length, 0) + g.length));

const gapMatches = (gaps: readonly string[], key: string, exact: boolean): string[] | null => {
  if (!/^[a-z]+$/.test(key) || key.length > 4) return null;
  if (gaps.length === 1) return !exact || gaps[0]!.length >= 3 || key.length === gaps[0]!.length ? [key] : null;
  const total = gaps.reduce((s, g) => s + g.length, 0);
  if (exact && gaps.every((g) => g.length < 3)) return key.length === total ? sliceByLengths(gaps, key) : null;
  return key.length === gaps.length ? [...key] : null;
};

const asLetters = ({ pattern, lead, trail }: RawReading, key: string, exact: boolean): BlankReading | null => {
  const parts = gapMatches(pattern.match(/_+/g) ?? [], key, exact);
  if (!parts) return null;
  const word = pattern.toLowerCase().split(/_+/).reduce((acc, chunk, i) => acc + chunk + (parts[i] ?? ''), '');
  return { pattern, word, missing: key, lead, trail };
};

const dedupeReadings = (list: readonly BlankReading[]): BlankReading[] => {
  const seen = new Set<string>();
  return list.filter((r) => {
    const k = `${r.pattern}|${r.word}|${r.missing}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
};

const bareKey = (raw: readonly RawReading[], answer: string, exact: boolean): string => {
  const clean = cleanLetters(answer.match(/^\s*(?:a|an|the|i)\s+(\S+)\s*$/i)?.[1] ?? '');
  return clean && raw.some((r) => asWord(r, clean, exact)) ? clean : '';
};

const collectFor = (raw: readonly RawReading[], key: string, exact: boolean): BlankReading[] =>
  (key ? raw.flatMap((r) => [asWord(r, key, exact), asLetters(r, key, exact)].filter((x): x is BlankReading => x !== null)) : []);

const collectAll = (raw: readonly RawReading[], answer: string, extra: readonly string[], evidence: string, exact: boolean) => {
  const bare = bareKey(raw, answer, exact);
  const isSentence = answer.trim().split(/\s+/).length >= 3;
  const keyFills = [...(bare ? collectFor(raw, bare, exact) : []), ...(isSentence ? [] : collectFor(raw, cleanLetters(answer), exact))];
  const sentenceWords = isSentence ? answer.split(/[^a-zA-Z]+/).filter((w) => w.length >= 2) : [];
  const clueWords = !keyFills.length ? evidence.split(/[^a-zA-Z]+/).filter((w) => w.length >= 2) : [];
  const wordFills = [...extra, ...sentenceWords, ...clueWords]
    .map(cleanLetters).filter(Boolean).flatMap((w) => raw.flatMap((r) => asWord(r, w, exact) ?? []));
  return dedupeReadings([...keyFills, ...wordFills]);
};

const startsWord = (rest: string, run: Run): boolean =>
  BE_FOLLOWS.test(run.after) || (SENTENCE_END.test(run.after) && rest.replace(/_/g, '').length === 1);

const likely = (pattern: string, mask: string, run: Run | null): number => {
  if (!run || pattern === mask) return 0;
  if (!/[b-hj-z]/i.test(pattern)) return -1;
  const at = mask.indexOf(pattern);
  const after = mask.length - at - pattern.length;
  const oddStart = at > 0 && (DETERMINED.test(run.before) || /^([^aeioul_])\1/i.test(pattern) || (mask[0] === 'I' && startsWord(pattern, run)));
  return oddStart || (after > 0 && run.trail === 'a' && SENTENCE_END.test(run.after)) ? -1 : at + after;
};

const pickReadings = (raw: readonly RawReading[], answer: string, extra: readonly string[], evidence: string, printed: ReadonlySet<string>) => {
  const exact = collectAll(raw, answer, extra, evidence, true);
  const misses = (printed.size > 0 && !exact.some((r) => printed.has(r.word))) || (extra.length > 0 && !exact.some((r) => extra.some((e) => cleanLetters(e) === r.word)));
  const fallback = !exact.length || misses ? collectAll(raw, answer, extra, evidence, false) : exact;
  return fallback.length ? fallback : exact;
};

/** All valid readings of a missing-letter blank, filtered to the clue's printed word when the clue names one. */
export const blankFills = (sentence: string, mask: string, answer: string, evidence: string, extra: readonly string[] = []): BlankFills => {
  const run = runOf(sentence, mask, answer);
  if (run?.contraction && !hasMaskedWord(run.rest)) return { readings: [], accepted: answer.trim() ? [answer.trim()] : [], pattern: mask };
  const raw = readingsOf(mask, run);
  const printed = new Set(evidence.toLowerCase().split(/[^a-z]+/).filter(Boolean));
  const all = pickReadings(raw, answer, extra, evidence, printed);
  if (!all.length) {
    const k = ONLY_I_OR_A.test(mask) && !TOUCHING_I_OR_A.test(sentence) && inSentence(sentence) ? answer.trim() : '';
    return { readings: [], accepted: k ? [k] : [], pattern: mask };
  }
  const clued = all.filter((r) => printed.has(r.word));
  const chosen = [...(clued.length ? clued : all)].sort((a, b) => likely(b.pattern, mask, run) - likely(a.pattern, mask, run));
  const matchedExtra = extra.map(cleanLetters).filter((e) => chosen.some((r) => r.word === e || r.missing === e));
  return { readings: chosen, accepted: unique([answer.trim(), ...chosen.flatMap((r) => [r.word, r.missing]), ...matchedExtra]), pattern: chosen[0]!.pattern };
};

const fitsLen = (pattern: string, len: number): boolean =>
  len <= pattern.replace(/[^a-z]/gi, '').length + (pattern.match(/_+/g) ?? []).length * 8;

export const fittingGap = (readings: readonly BlankReading[], word: string): string | undefined => {
  const low = cleanLetters(word);
  if (low.length < 2) return undefined;
  return readings.reduce<string | undefined>((found, r) => {
    if (found || !fitsLen(r.pattern, low.length)) return found;
    const lead = r.lead.toLowerCase();
    const pat = r.pattern.toLowerCase();
    if (lead && fitsLen(r.pattern, low.length - lead.length) && low.startsWith(lead) && new RegExp(`^${lead}${pat.replace(/_+/g, '[a-z]+')}$`).test(low)) return undefined;
    const hit = new RegExp(`^${pat.replace(/_+/g, '([a-z]+)')}$`).exec(low);
    const gap = hit ? hit.slice(1).join('') : '';
    return gap.length === r.missing.length && gap !== r.missing ? gap : undefined;
  }, undefined);
};
