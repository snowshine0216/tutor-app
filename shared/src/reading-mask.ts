// T113: in "a c _ t" the a may be the article or the word's first letter, and in "It's a c _ t" the s before it is no
// part of the word. Every such reading is accepted. Pure.

type LetterFill = { pattern: string; word: string; missing: string; joined?: readonly string[]; asRun?: boolean };
// A reading of the spaced run: the mask it leaves, and the printed letters it leaves out on each side.
type Reading = { pattern: string; lead: string; trail: string };
type Run = { leads: readonly string[]; trail: string; before: string; after: string };

const DETERMINED = /(?<![a-z])(?:a|an|the|my|your|his|our|their)$/i; // no article can follow these
const SENTENCE_END = /^\s*(?:$|[.,!?;:。，！？；：])/;
const ASKS_AM_I = /(?:^|[^a-z])(?:am|was|(?:are|was)n['’])$/i; // "Am I a g _ r l?", "Aren't I a …": I and a both stand apart
const BE_FOLLOWS = /^\s+(?:is|are)\b/i;
// What the front of the run may leave out: a contraction's letter, an a or I, or both.
const leadsOf = (run: string, before: string, keyedWithA: boolean): string[] => {
  const [first = '', second = '', third = ''] = run.split(/\s+/);
  const contraction = /[a-z]['’]$/i.test(before) && /^[a-z]$/i.test(first) ? first : '';
  const article = /^[aAI]$/;
  const both = keyedWithA || ASKS_AM_I.test(before);
  if (contraction) {
    return ['', contraction, ...(article.test(second) ? [contraction + second] : []), ...(both && second === 'I' && /^a$/i.test(third) ? [first + second + third] : [])];
  }
  if (first === 'I' && /^a$/i.test(second) && both) return ['', first, first + second];
  return article.test(first) ? ['', first] : [''];
};

// The spaced run of the sentence that was read as this mask; an attached mask has none. A long blank with only I and
// a around it ("I ____ a girl") is a whole word left out, not a spaced word.
const runOf = (sentence: string, mask: string, answer: string): Run | null => {
  const chars = mask.split('');
  const run = chars.map((c, i) => (i === 0 ? c : `${c === '_' && chars[i - 1] === '_' ? '\\s*' : '\\s+'}${c}`)).join('');
  const hit = new RegExp(`(^|[^a-zA-Z_])(${run})(?![a-zA-Z_])`).exec(sentence);
  if (!hit || (/__/.test(hit[2]!) && !/[^aAI_]/.test(mask))) return null;
  const start = hit.index + hit[1]!.length;
  const before = sentence.slice(0, start).trim();
  return {
    leads: leadsOf(hit[2]!, before, /^\s*an?\s/i.test(answer)), trail: /\s[aI]$/.test(hit[2]!) ? mask.slice(-1) : '',
    before, after: sentence.slice(start + hit[2]!.length),
  };
};

// The first reading is the whole run.
const readingsOf = (mask: string, run: Run | null): Reading[] => (run?.leads ?? ['']).flatMap((lead) =>
  (run?.trail ? ['', run.trail] : ['']).map((trail) => ({ pattern: mask.slice(lead.length, mask.length - trail.length), lead, trail })))
  .filter((r) => /[a-z]/i.test(r.pattern) && r.pattern.includes('_'));

// The answer key read as the whole word, or as only the missing letters.
const asWord = ({ pattern, lead, trail }: Reading, key: string): LetterFill | 'too-long' | null => {
  const hit = key.match(new RegExp(`^${pattern.toLowerCase().replace(/_+/g, '([a-z]+)')}$`));
  if (!hit) return null;
  const missing = hit.slice(1).join('');
  if (missing.length > 8) return 'too-long';
  // Spelled aloud with what stands beside it: "a c a t", after "It's" also "s a c a t", and "I s e e" or "I s e e a".
  const fronts = lead ? [...lead].map((_, i) => lead.slice(i)) : [lead];
  const joined = fronts.flatMap((front) => [...new Set([`${front}${key}${trail}`, `${front}${key}`])]).map((s) => s.toLowerCase());
  return { pattern, word: key, missing, joined };
};

const asLetters = ({ pattern }: Reading, key: string): LetterFill | null => {
  const gaps = (pattern.match(/_+/g) ?? []).length;
  const fits = gaps === 1 ? /^[a-z]{1,4}$/.test(key) : key.length === gaps && /^[a-z]+$/.test(key);
  if (!fits) return null;
  let i = 0;
  const word = pattern.toLowerCase().replace(/_+/g, () => (gaps === 1 ? key : key[i++] ?? ''));
  return { pattern, word, missing: key };
};

// A key that is the whole word in some reading is a word; otherwise it is the missing letters in every reading. The
// whole run is read either way, so nothing it accepts is lost.
const fillsOf = (readings: readonly Reading[], key: string): LetterFill[] => {
  const words = readings.map((r) => asWord(r, key));
  // One letter per underscore is the closest reading ("a _ _ l e" misses pp, not app); the whole run always counts.
  const found = words.flatMap((f, i) => {
    if (!f || f === 'too-long') return [];
    return i === 0 || f.missing.length === f.pattern.replace(/[^_]/g, '').length ? [f] : [];
  });
  if (!found.length) return readings.flatMap((r) => asLetters(r, key) ?? []);
  const asRun = words[0] ? null : asLetters(readings[0]!, key);
  return asRun ? [...found, asRun] : found;
};

// "a cat" or "I am" keys the word with its article or subject: the word alone, where it is one. A longer key is a
// sentence, and the rest of it is no word.
const bareKey = (readings: readonly Reading[], answer: string): string => {
  const rest = answer.match(/^\s*(?:a|an|the|i)\s+(\S+)\s*$/i)?.[1]?.toLowerCase().replace(/[^a-z]/g, '') ?? '';
  return rest && readings.some((r) => asWord(r, rest)) ? rest : '';
};

// "I _ e" with nothing after it, or "I _ e is cold": that I starts the word, it is no pronoun.
const startsWord = (rest: string, run: Run): boolean => BE_FOLLOWS.test(run.after)
  || (SENTENCE_END.test(run.after) && rest.replace(/_/g, '').length === 1);

// How likely a pattern is, for what is asked later: the article is left out, unless the print or the key forbids it.
const likely = (pattern: string, mask: string, run: Run | null): number => {
  if (!run || pattern === mask) return 0;
  // Printing only I and a, a shorter reading cannot be told from an article: the whole run stays.
  if (!/[b-hj-z]/i.test(pattern)) return -1;
  const at = mask.indexOf(pattern);
  const after = mask.length - at - pattern.length;
  const odd = (at > 0 && (DETERMINED.test(run.before) || /^([^aeioul_])\1/i.test(pattern)
    || (mask[0] === 'I' && startsWord(pattern, run))))
    || (after > 0 && run.trail === 'a' && SENTENCE_END.test(run.after));
  return odd ? -1 : at + after;
};

/** The words this blank can stand for under its key, the likeliest first. No reading is ever dropped for its
 *  context; printed evidence only says which comes first. `asRun` marks the whole run under the key as written, the
 *  only reading there was before T113. */
export const letterFills = (sentence: string, mask: string, answer: string, evidence: string): LetterFill[] => {
  const run = runOf(sentence, mask, answer);
  const readings = readingsOf(mask, run);
  const bare = bareKey(readings, answer);
  const fills = [...(bare ? fillsOf(readings, bare) : []), ...fillsOf(readings, answer.toLowerCase().replace(/[^a-z]/g, '')).map((f) => ({ ...f, asRun: f.pattern === mask }))];
  const printed = evidence.toLowerCase().split(/[^a-z]+/);
  // Not for a shorter reading that prints only I and a: evidence cannot tell its "a_" from an article.
  const plain = (f: LetterFill) => f.pattern === mask || /[b-hj-z]/i.test(f.pattern);
  const rank = (f: LetterFill) => (plain(f) && printed.includes(f.word) ? 10 : 0) + likely(f.pattern, mask, run);
  return [...fills].sort((a, b) => rank(b) - rank(a));
};
