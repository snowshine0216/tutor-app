// F03: speech recognition writes a spoken letter name as a word ("u" is heard as "you"). Pure.
// Replies are cleaned in letter-clean.ts; this reads the letters named in them and holds the last gate.
import { isHelpQuestion } from './help';
import { blankSize, dehesitated, fillsGap, fittingWord, FRAMES, hesitates, letterOf, nameOf, paused, unframed, type MissingLetters } from './letter-clean';
import { englishPart } from './letter-mixed';
import type { ReadingAnswerAssessment, ReadingAnswerSpec } from './reading-check';

// "yes, P P" and "no, P P" lead with a word to us; a Chinese "不是" needs its pause, or it means "not".
const ANSWER_LEAD = /^(?:(?:yes|yeah|yea|yep|yup|ya|no|nope|okay|ok|sure)(?![a-z])[,，.!\s]+|(?:对|是的|不是|不对|不)\s*[,，.!。！]\s*)/i;
// Only a right answer is looked for behind it, so here any article may go.
const ANY_ARTICLE = /^(?:a|the)\s+(?=.)/i;
export const TRAILING_NAV = /(?:[，,\s]+|\b)(?:下一题|跳过|next one|next)[.!。！？\s]*$/i;

// Every way to take some of it off, so an answer that is itself one of those words ("right") is still tried.
export const peeled = (forms: readonly string[]): readonly string[] => {
  const steps = [...FRAMES, ANSWER_LEAD, ANY_ARTICLE, TRAILING_NAV].map((re) => (f: string) => f.replace(re, ''));
  const next = [...new Set(forms.flatMap((f) => steps.map((step) => step(f).trim())))].filter((f) => f && !forms.includes(f));
  return next.length ? peeled([...forms, ...next]) : forms;
};

/** A missing-letters reply without its framing, tails, navigation or leading yes, no or article, when what is left
 *  is right on its own. A reply asking with 吗 is left as said. */
export const afterLead = (spec: MissingLetters | undefined, said: string, match: (spec: MissingLetters, rest: string) => string | null) => {
  if (!spec || said.includes('吗')) return said;
  const right = peeled([said, spokenWords(said)]).filter((f) => !/\p{Script=Han}/u.test(f) && match(spec, f) !== null);
  return right.length ? right.reduce((a, b) => (b.length < a.length ? b : a)) : said;
};

const ONLY_WHY = /^why(?: why)*$/;

/** A help check for a reply in a letter blank. "why" is Y's name, so a reply that is only "why" once framing, yes or
 *  no and navigation are gone is that letter; "why is it …" and other words around it still ask. */
export const letterHelp = (spec: MissingLetters | undefined, said: string) => {
  const english = spokenWords(dehesitated(/\p{Script=Han}/u.test(said) ? (englishPart(said) ?? said) : said, spec));
  const onlyWhy = Boolean(spec) && !/\bwhy is (?:it|that)\b/.test(english) && peeled([english]).some((f) => ONLY_WHY.test(f));
  // Chinese asking around it ("为什么 why") still counts.
  return isHelpQuestion(onlyWhy ? said.replace(/\bwhy\b/gi, 'y') : said);
};

const oneName = (text: string) => text.replace(/\bdouble (?:u|you)\b/g, 'double-u');

/** What was said, without case or punctuation. */
export const spokenWords = (said: string) => said.toLowerCase().replace(/’/g, "'").replace(/[.,!?;:，。！？、；：“”"]+/g, ' ')
  .replace(/\s+/g, ' ').trim();

export const letterNamed = (heard: string): string | undefined => nameOf(oneName(spokenWords(dehesitated(heard))));

/** A word heard in a missing-letters blank that may be a letter's name; the blank's own word ("be") is not. */
export const misheard = (spec: ReadingAnswerSpec, word: string) => spec.kind === 'english-fill'
  && spec.mode === 'missing-letters' && Boolean(letterNamed(word)) && !spec.accepted.includes(word.toLowerCase());

// The words of a reply once hesitations and framing are gone.
const bare = (said: string, spec: MissingLetters) => unframed(spokenWords(paused(dehesitated(said, spec))), spec);

/** The one letter the words stand for ("u", "u u", "oh, you"); plain when she needed no letter name or "oh". */
const namedLetter = (said: string, spec: MissingLetters) => {
  const all = oneName(bare(said, spec)).split(' ');
  const words = all.length > 1 && all[0] === 'oh' ? all.slice(1) : all;
  const letters = new Set(words.map(letterOf));
  const [letter] = letters;
  return letters.size === 1 && letter ? { letter, words, plain: words === all && words.every((w) => w.length === 1) } : undefined;
};

const doubled = (text: string) => text.replace(/\bdouble (\S+)/g, (both, word) => (letterOf(word) ? `${word} ${word}` : both));

/** The words of a spelled reply, "double p" written out. */
export const spokenLetters = (text: string) => doubled(oneName(text)).split(' ');

// Every letter in order, repeats kept ("oh you" is "ou"); a leading "oh" beyond the blank's size is a hesitation.
const letterRun = (said: string, spec: MissingLetters, size: number) => {
  const all = doubled(oneName(bare(said.replace(/-/g, ' '), spec))).split(' ');
  // A leading "the" or "a" is an article when enough letters follow it; "a a" still means two.
  const extra = all[0] === 'oh' ? all.length > size : /^(?:a|the)$/.test(all[0]!) && all.length > size;
  const words = extra ? all.slice(1) : all;
  const letters = words.map(letterOf);
  return letters.every(Boolean) ? { letter: letters.join(''), words, plain: words === all && words.every((w) => w.length === 1) } : undefined;
};

/** The letters she named for this blank; `letter` holds them all. */
export const namedLetters = (said: string, spec: MissingLetters) => {
  const size = blankSize(spec);
  return size > 1 ? letterRun(said, spec, size) : namedLetter(said, spec);
};

export const uncertain = (candidate: string) => ({ kind: 'confirm' as const, reason: 'uncertain' as const, candidate });

/** What to confirm for an uncertain fill: the letter a heard name stands for, unless the word itself fits the pattern. */
export const uncertainFill = (spec: ReadingAnswerSpec | undefined, heard: string) => {
  const letter = letterNamed(heard);
  const named = letter && fillsGap(spec) && !fittingWord([spokenWords(heard)], spec, letter);
  return named ? { ...uncertain(letter), letter: true } : uncertain(heard);
};

export const whichLetters = (spec: ReadingAnswerSpec | undefined) => {
  const one = blankSize(spec) === 1;
  return { kind: 'retry' as const, prompt: `Which ${one ? 'letter is' : 'letters are'} missing? Just tell me the ${one ? 'letter' : 'letters'}.` };
};

// A blank for several letters is asked about all of them in order, never about one.
const heardSeveral = (spec: MissingLetters, said: string) => {
  const named = namedLetters(said, spec);
  if (!named || fittingWord(named.words, spec, named.letter)) return undefined;
  return { ...uncertain(named.letter), letter: true };
};

const heardOne = (spec: MissingLetters, said: string) => {
  const named = namedLetter(said, spec);
  if (!named) return undefined;
  const word = fittingWord(named.words, spec, named.letter);
  if (!word) return { ...uncertain(named.letter), letter: true };
  // The bare word is left as heard; a framed one is asked about without its framing.
  return word === said.toLowerCase().replace(/[.。!！\s]+$/, '') ? undefined : uncertain(word);
};

/** A missing-letters reply that names letters in other words: what to ask, or nothing to leave it to the checker.
 *  `found` is the checker's own reading of the reply; a right one never comes here. */
export const heardLetter = (spec: MissingLetters | undefined, said: string, found: string | null) => {
  if (!spec) return undefined;
  if (blankSize(spec) > 1) return heardSeveral(spec, said);
  return /^[a-z]$/i.test(found ?? '') ? undefined : heardOne(spec, said);
};

// "不是 A", with no pause between, says it is not A.
const denied = (said: string, word: string) => [...said.matchAll(/不是\s*([a-z-]+)/gi)]
  .some(([, next]) => letterOf(next!.toLowerCase()) === word[0]?.toLowerCase());

// One word of Latin letters, with its end punctuation. Anything longer, or any Chinese, is a phrase.
const ONE_WORD = /^[a-z'’-]*[.!?。！？]*$/i;

// The words that would be stored as her mistake if this reading stood, or were confirmed with a yes.
const atRisk = (a: ReadingAnswerAssessment) => {
  if (a.kind === 'verdict') return a.verdict.right ? '' : a.verdict.answer;
  return a.kind === 'confirm' && a.reason !== 'ambiguous' ? a.candidate : '';
};

// Letters she said one by one, joined: the answer is not a word found in the reply.
const joined = (said: string, word: string) => !new RegExp(`(?<![a-z])${word}(?![a-z])`, 'i').test(said);

/** The last gate before anything wrong is recorded in a missing-letter blank. A phrase or bare framing is never her
 *  answer, nor is a letter she said it is not; joined letters are graded only when they are as many as the blank takes, and nothing is graded wrong at once
 *  beside a hesitation. */
export const lastGate = (spec: MissingLetters | undefined, said: string, a: ReadingAnswerAssessment): ReadingAnswerAssessment => {
  const risk = atRisk(a).trim();
  if (!spec || !risk) return a;
  if (!ONE_WORD.test(risk) || (said && !unframed(spokenWords(said), spec))) return whichLetters(spec); // only framing
  const word = risk.replace(/[.!?。！？]+$/, '');
  const size = blankSize(spec);
  const letters = (a.kind === 'confirm' && a.letter) || (word.length === 1 && size > 1) || joined(said, word);
  const hedged = hesitates(said, spec);
  const unfit = hedged && word.length > 1 && !letters && !fittingWord([word.toLowerCase()], spec);
  if (unfit || denied(said, word) || (letters && word.length !== size)) return whichLetters(spec);
  if (!hedged || a.kind !== 'verdict') return a;
  return word.length === size ? { ...uncertain(word.toLowerCase()), letter: true } : uncertain(word); // ask, never grade
};
