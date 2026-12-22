// F03: speech recognition writes a spoken letter name as a word ("u" is heard as "you"). Pure.
// The first reading of her answer and the open letter question share this one normalisation.
import type { ReadingAnswerAssessment, ReadingAnswerSpec } from './reading-check';

const LETTER_NAMES = new Map([
  ['pea', 'p'], ['pee', 'p'], ['bee', 'b'], ['bea', 'b'], ['see', 'c'], ['sea', 'c'], ['tea', 't'], ['tee', 't'],
  ['jay', 'j'], ['kay', 'k'], ['queue', 'q'], ['cue', 'q'], ['why', 'y'], ['eye', 'i'], ['oh', 'o'], ['you', 'u'], ['are', 'r'], ['be', 'b'],
  ['dee', 'd'], ['gee', 'g'], ['ell', 'l'], ['em', 'm'], ['en', 'n'], ['ar', 'r'], ['ess', 's'], ['ex', 'x'], ['eff', 'f'],
  ['vee', 'v'], ['zee', 'z'], ['zed', 'z'], ['aitch', 'h'], ['double-u', 'w'],
]);

const FILLER = /^(?:um+|uh+|hmm+|er)(?![a-z]) ?/;
const ZH_FILLER = /^(?:嗯+|呃+|哦+|啊+) ?/;
/** Words around a letter that add nothing to it ("it's U", "I mean U", "yes I do", "a U"). */
const FRAME = /^(?:(?:i mean|i meant|i said|i think|i do|i did|it is|it's|it was|that is right|that's right|that is|that's|the letters are|the letters|letters|the letter is|the letter|letter|correct|right|please|thank you|thanks)(?![a-z])|我说的是|我是说|字母|是) ?/;
const TAIL = / ?(?:(?<![a-z])(?:please|thank you|thanks|yes|yeah)|对|呀|啊|吧|哦)$/;

export const strip = (text: string, patterns: readonly RegExp[]): string => {
  const next = patterns.reduce((t, re) => t.replace(re, ''), text);
  return next === text ? text : strip(next, patterns);
};

// "a U" is one letter; in a blank for several, "a a" is two, so there the article is judged with the letters.
// Before a yes-word it is the letter A ("A, okay"), so it stays. "the right" is still the blank's word.
const YES_WORD = '(?:yes|yeah|yea|yep|yup|ya|ok|okay|sure)';
const ARTICLE = new RegExp(`^(?:a (?!(?:${YES_WORD}|right|correct|please|thanks)$)|the (?!${YES_WORD}$))(?=[a-z]+$)`);

// "yes, P P" and "no, P P" lead with a word to us, "the P P" with an article; a Chinese "不是" needs its pause,
// or it means "not".
const ANSWER_LEAD = /^(?:(?:yes|yeah|no|nope|okay|ok)(?![a-z])[,，.!\s]+|(?:对|是的|不是|不对|不)\s*[,，.!。！]\s*|(?:the|a)\s+(?=[a-z](?![a-z])))/i;

// What may come off a reply before it is compared with the key.
const PEEL = [FILLER, ZH_FILLER, /^oh (?=.)/, FRAME, TAIL, ANSWER_LEAD, ARTICLE];

// Every way to take some of it off, so an answer that is itself one of those words ("right") is still tried.
const peeled = (forms: readonly string[]): readonly string[] => {
  const next = [...new Set(forms.flatMap((f) => PEEL.map((re) => f.replace(re, '').trim())))]
    .filter((f) => f && !forms.includes(f));
  return next.length ? peeled([...forms, ...next]) : forms;
};

/** A missing-letters reply without its hesitations, framing, tails or leading yes, no or article, when what is
 *  left is right on its own. Nothing else reads the reply before this, so no article is lost from "a p p l e". */
export const afterLead = (spec: ReadingAnswerSpec | undefined, said: string, match: (spec: MissingLetters, rest: string) => string | null) => {
  if (spec?.kind !== 'english-fill' || spec.mode !== 'missing-letters') return said;
  const right = peeled([said, spokenWords(said)]).filter((f) => !/\p{Script=Han}/u.test(f) && match(spec, f) !== null);
  return right.length ? right.reduce((a, b) => (b.length < a.length ? b : a)) : said;
};

/** How many letters the blank takes, from its accepted answers; 1 outside missing-letter blanks. */
export const blankSize = (spec: ReadingAnswerSpec | undefined) => (spec?.kind === 'english-fill' && spec.mode === 'missing-letters'
  ? Math.min(...spec.accepted.map((a) => a.replace(/[^a-z]/gi, '').length)) : 1);

/** More letters than any accepted form has: never read back to her. */
export const tooMany = (spec: ReadingAnswerSpec | undefined, letters: string) => spec?.kind === 'english-fill'
  && letters.length > Math.max(...spec.accepted.map((a) => a.replace(/[^a-z]/gi, '').length));

/** What surrounds the letters in a reply to a blank of this size. */
export const framing = (size: number) => (size > 1 ? [FRAME, TAIL] : [FRAME, ARTICLE, TAIL]);

const letterOf = (word: string) => (/^[a-z]$/.test(word) ? word : LETTER_NAMES.get(word));

const oneName = (text: string) => text.replace(/\bdouble (?:u|you)\b/g, 'double-u');

/** What was said, without case, punctuation or a leading hesitation. */
export const spokenWords = (said: string) => said.toLowerCase().replace(/’/g, "'").replace(/[.,!?;:，。！？、；：“”"]+/g, ' ')
  .replace(/\s+/g, ' ').trim().replace(FILLER, '');

export const letterNamed = (heard: string): string | undefined => LETTER_NAMES.get(oneName(spokenWords(heard)));

/** A word heard in a missing-letters blank that may be a letter's name; the blank's own word ("be") is not. */
export const misheard = (spec: ReadingAnswerSpec, word: string) => spec.kind === 'english-fill'
  && spec.mode === 'missing-letters' && Boolean(letterNamed(word)) && !spec.accepted.includes(word.toLowerCase());

/** The one letter the words stand for ("u", "um, u u", "oh, you"); plain when she needed no letter name or "oh". */
const namedLetter = (said: string) => {
  const all = oneName(strip(spokenWords(said), [FILLER, ZH_FILLER, ...framing(1)])).split(' ');
  const words = all.length > 1 && all[0] === 'oh' ? all.slice(1) : all;
  const letters = new Set(words.map(letterOf));
  const [letter] = letters;
  return letters.size === 1 && letter ? { letter, words, plain: words === all && words.every((w) => w.length === 1) } : undefined;
};

const doubled = (text: string) => text.replace(/\bdouble (\S+)/g, (both, word) => (letterOf(word) ? `${word} ${word}` : both));

// Every letter in order, repeats kept ("oh you" is "ou"); a leading "oh" beyond the blank's size is a hesitation.
const letterRun = (said: string, size: number) => {
  const text = strip(spokenWords(said).replace(/-/g, ' '), [FILLER, ZH_FILLER, ...framing(size)]);
  const all = doubled(oneName(text)).split(' ');
  // A leading "the" or "a" is an article when enough letters follow it; "a a" still means two.
  const extra = all[0] === 'oh' ? all.length > size : /^(?:a|the)$/.test(all[0]!) && all.length > size;
  const words = extra ? all.slice(1) : all;
  const letters = words.map(letterOf);
  return letters.every(Boolean) ? { letter: letters.join(''), words, plain: words === all && words.every((w) => w.length === 1) } : undefined;
};

/** The letters she named for a blank of this size; `letter` holds them all. */
export const namedLetters = (said: string, size: number) => (size > 1 ? letterRun(said, size) : namedLetter(said));

// How many letters the blank takes comes from the pattern and the accepted forms, not from the underscores.
const fillsGap = (spec: ReadingAnswerSpec | undefined) => {
  if (spec?.kind !== 'english-fill' || spec.mode !== 'missing-letters' || !spec.pattern) return undefined;
  const shape = new RegExp(`^${spec.pattern.toLowerCase().replace(/_+/g, '[a-z]+')}$`);
  const printed = spec.pattern.replace(/_/g, '').length;
  const gaps = spec.accepted.map((form) => form.toLowerCase().replace(/[^a-z]/g, ''))
    .map((form) => (shape.test(form) ? form.length - printed : form.length));
  return (word: string) => shape.test(word) && gaps.includes(word.length - printed);
};

/** The heard word that fits the printed blank, so it stays a word. */
export const fittingWord = (words: readonly string[], spec: ReadingAnswerSpec | undefined) => {
  const fills = fillsGap(spec);
  return fills && words.find((w) => w.length > 1 && fills(w));
};

const uncertain = (candidate: string) => ({ kind: 'confirm' as const, reason: 'uncertain' as const, candidate });

/** What to confirm for an uncertain fill: the letter a heard name stands for, unless the word itself fits the pattern. */
export const uncertainFill = (spec: ReadingAnswerSpec | undefined, heard: string) => {
  const letter = letterNamed(heard);
  const named = letter && fillsGap(spec) && !fittingWord([spokenWords(heard)], spec);
  return named ? { ...uncertain(letter), letter: true } : uncertain(heard);
};

type MissingLetters = Extract<ReadingAnswerSpec, { kind: 'english-fill' }>;

export const whichLetters = (spec: ReadingAnswerSpec | undefined) => {
  const one = blankSize(spec) === 1;
  return { kind: 'retry' as const, prompt: `Which ${one ? 'letter is' : 'letters are'} missing? Just tell me the ${one ? 'letter' : 'letters'}.` };
};

// A blank for several letters is asked about all of them in order, never about one.
const heardSeveral = (spec: MissingLetters, said: string) => {
  const named = namedLetters(said, blankSize(spec));
  if (!named || fittingWord(named.words, spec)) return undefined;
  const ask = named.letter.length > 1 && !tooMany(spec, named.letter);
  return ask ? { ...uncertain(named.letter), letter: true } : whichLetters(spec);
};

const heardOne = (spec: MissingLetters, said: string) => {
  const named = namedLetter(said);
  if (!named) return undefined;
  const word = fittingWord(named.words, spec);
  if (!word) return { ...uncertain(named.letter), letter: true };
  // The bare word is left as heard; a framed one is asked about without its framing.
  return word === said.toLowerCase().replace(/[.。!！\s]+$/, '') ? undefined : uncertain(word);
};

/** A missing-letters reply that names letters in other words: what to ask, or nothing to leave it to the checker.
 *  `found` is the checker's own reading of the reply; a right one never comes here. */
export const heardLetter = (spec: ReadingAnswerSpec | undefined, said: string, found: string | null) => {
  if (spec?.kind !== 'english-fill' || spec.mode !== 'missing-letters') return undefined;
  if (blankSize(spec) > 1) return heardSeveral(spec, said);
  return /^[a-z]$/i.test(found ?? '') ? undefined : heardOne(spec, said);
};

// One word of Latin letters, with its end punctuation. Anything longer, or any Chinese, is a phrase.
const ONE_WORD = /^[a-z'’-]*[.!?。！？]*$/i;

// The words that would be stored as her mistake if this reading stood, or were confirmed with a yes.
const atRisk = (a: ReadingAnswerAssessment) => {
  if (a.kind === 'verdict') return a.verdict.right ? '' : a.verdict.answer;
  return a.kind === 'confirm' && a.reason !== 'ambiguous' ? a.candidate : '';
};

/** In a missing-letters blank a phrase is never her answer, nor is one letter where several are missing: ask for
 *  the letters instead, so no "yes" can save it. */
export const notAPhrase = (spec: ReadingAnswerSpec | undefined, a: ReadingAnswerAssessment): ReadingAnswerAssessment => {
  if (spec?.kind !== 'english-fill' || spec.mode !== 'missing-letters') return a;
  const risk = atRisk(a).trim();
  return !ONE_WORD.test(risk) || (risk.length === 1 && blankSize(spec) > 1) ? whichLetters(spec) : a;
};
