// F03: speech recognition writes a spoken letter name as a word ("u" is heard as "you"). Pure.
// The first reading of her answer and the open letter question share this one normalisation.
import type { ReadingAnswerAssessment, ReadingAnswerSpec } from './reading-check';

const LETTER_NAMES = new Map([
  ['pea', 'p'], ['pee', 'p'], ['bee', 'b'], ['bea', 'b'], ['see', 'c'], ['sea', 'c'], ['tea', 't'], ['tee', 't'],
  ['jay', 'j'], ['kay', 'k'], ['queue', 'q'], ['cue', 'q'], ['why', 'y'], ['eye', 'i'], ['oh', 'o'], ['you', 'u'], ['are', 'r'],
  ['dee', 'd'], ['gee', 'g'], ['ell', 'l'], ['em', 'm'], ['en', 'n'], ['ar', 'r'], ['ess', 's'], ['ex', 'x'], ['eff', 'f'],
  ['vee', 'v'], ['zee', 'z'], ['zed', 'z'], ['aitch', 'h'], ['double-u', 'w'],
]);

const FILLER = /^(?:um+|uh+|hmm+|er)(?![a-z]) ?/;
const ZH_FILLER = /^(?:嗯+|呃+|哦+|啊+) ?/;
/** Words around a letter that add nothing to it ("it's U", "I mean U", "yes I do", "a U"). */
export const FRAME = /^(?:(?:i mean|i meant|i said|i think|i do|i did|it is|it's|it was|that is right|that's right|that is|that's|the letter is|the letter|letter|correct|right|please|thank you|thanks)(?![a-z])|(?:a|the) (?=[a-z]+$)|我说的是|我是说|字母|是) ?/;
export const TAIL = / ?(?:(?<![a-z])(?:please|thank you|thanks|yes|yeah)|对|呀|啊|吧|哦)$/;

export const strip = (text: string, patterns: readonly RegExp[]): string => {
  const next = patterns.reduce((t, re) => t.replace(re, ''), text);
  return next === text ? text : strip(next, patterns);
};

const oneName = (text: string) => text.replace(/\bdouble (?:u|you)\b/g, 'double-u');

/** What was said, without case, punctuation or a leading hesitation. */
export const spokenWords = (said: string) => said.toLowerCase().replace(/’/g, "'").replace(/[.,!?;:，。！？、；：“”"]+/g, ' ')
  .replace(/\s+/g, ' ').trim().replace(FILLER, '');

export const letterNamed = (heard: string): string | undefined => LETTER_NAMES.get(oneName(spokenWords(heard)));

/** The one letter the words stand for ("u", "um, u u", "oh, you"); plain when she needed no letter name or "oh". */
export const namedLetter = (said: string) => {
  const all = oneName(strip(spokenWords(said), [FILLER, ZH_FILLER, FRAME, TAIL])).split(' ');
  const words = all.length > 1 && all[0] === 'oh' ? all.slice(1) : all;
  const letters = new Set(words.map((w) => (/^[a-z]$/.test(w) ? w : LETTER_NAMES.get(w))));
  const [letter] = letters;
  return letters.size === 1 && letter ? { letter, words, plain: words === all && words.every((w) => w.length === 1) } : undefined;
};

/** The heard word that fits the printed pattern (only letters and underscores), so it stays a word. */
export const fittingWord = (words: readonly string[], pattern: string | undefined) => {
  if (!pattern) return undefined;
  const shape = new RegExp(`^${pattern.toLowerCase().replace(/_+/g, '[a-z]+')}$`);
  return words.find((w) => w.length > 1 && shape.test(w));
};

const uncertain = (candidate: string) => ({ kind: 'confirm' as const, reason: 'uncertain' as const, candidate });

/** What to confirm for an uncertain fill: the letter a heard name stands for, unless the word itself fits the pattern. */
export const uncertainFill = (pattern: string | undefined, heard: string) => {
  const letter = letterNamed(heard);
  const named = letter && pattern && !fittingWord([spokenWords(heard)], pattern);
  return named ? { ...uncertain(letter), letter: true } : uncertain(heard);
};

/** A missing-letters reply that names one letter in other words: what to ask, or nothing to leave it to the checker.
 *  `found` is the checker's own reading of the reply and `right` its verdict. */
export const heardLetter = (spec: ReadingAnswerSpec | undefined, said: string, found: string | null, right = false) => {
  if (spec?.kind !== 'english-fill' || spec.mode !== 'missing-letters') return undefined;
  if (right || /^[a-z]$/i.test(found ?? '')) return undefined;
  const named = namedLetter(said);
  // A blank for several letters keeps a repeated plain letter as the pair it spells.
  if (!named || (named.plain && !spec.accepted.some((a) => a.length === 1))) return undefined;
  const word = fittingWord(named.words, spec.pattern);
  if (!word) return { ...uncertain(named.letter), letter: true };
  // The bare word is left as heard; a framed one is asked about without its framing.
  return word === said.toLowerCase().replace(/[.。!！\s]+$/, '') ? undefined : uncertain(word);
};

// One word of Latin letters, with its end punctuation. Anything longer, or any Chinese, is a phrase.
const ONE_WORD = /^[a-z'’-]*[.!?。！？]*$/i;

const whichLetter = (one: boolean) =>
  `Which ${one ? 'letter is' : 'letters are'} missing? Just tell me the ${one ? 'letter' : 'letters'}.`;

// The words that would be stored as her mistake if this reading stood, or were confirmed with a yes.
const atRisk = (a: ReadingAnswerAssessment) => {
  if (a.kind === 'verdict') return a.verdict.right ? '' : a.verdict.answer;
  return a.kind === 'confirm' && a.reason !== 'ambiguous' && !a.letter ? a.candidate : '';
};

/** In a missing-letters blank a phrase is never her answer: ask for the letter instead, so no "yes" can save it. */
export const notAPhrase = (spec: ReadingAnswerSpec | undefined, a: ReadingAnswerAssessment): ReadingAnswerAssessment => {
  if (spec?.kind !== 'english-fill' || spec.mode !== 'missing-letters' || ONE_WORD.test(atRisk(a).trim())) return a;
  return { kind: 'retry', prompt: whichLetter(spec.accepted.some((known) => known.length === 1)) };
};
