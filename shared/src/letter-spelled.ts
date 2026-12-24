// T113: an accepted answer spelled with letter names, exactly as she said it ("a em" is "am"). Pure.
import { dehesitated, letterOf, type MissingLetters } from './letter-clean';
import { agreeing } from './letter-mixed';
import { peeled, spokenLetters, spokenWords, uncertain } from './letter-name';

type Piece = { word: string; named: boolean };

// Her words cut into accepted answers, each a word ("moon") or letters one by one ("bee oh why"); none if any is left.
const pieces = (words: readonly string[], takes: (word: string) => boolean, memo = new Map<number, Piece[] | null>()): Piece[] | undefined => {
  if (!words.length) return [];
  const saved = memo.get(words.length);
  if (saved !== undefined) return saved ?? undefined;
  const starts = words.map((_, i) => words.slice(0, words.length - i)).flatMap((run) => {
    const spelled = run.map((w) => letterOf(w) ?? '?').join('');
    return [...(takes(spelled) ? [{ run, word: spelled, named: true }] : []), ...(run.length === 1 && takes(run[0]!) ? [{ run, word: run[0]!, named: false }] : [])];
  });
  const cut = starts.map(({ run, word, named }) => {
    const rest = pieces(words.slice(run.length), takes, memo);
    return rest && [{ word, named }, ...rest];
  }).find(Boolean);
  memo.set(words.length, cut ?? null);
  return cut;
};

// Two different spellings in one reply ("P P L E, P P") are too many letters to choose from.
const answersIn = (words: readonly string[], takes: (word: string) => boolean) => {
  const cut = words.length > 1 ? pieces(words, takes) : undefined;
  return cut && new Set(cut.filter(({ named }) => named).map(({ word }) => word)).size < 2 ? cut.map(({ word }) => word) : undefined;
};

// "letter C, letter A" and "C A T，老师": the words around the letters, also between them, and hyphens ("a - en-tea").
const FILLER = /(?<![a-z])(?:letters?(?!\s+(?:are|is)\b)|teacher)(?![a-z])/gi;
const unfilled = (said: string) => (agreeing(said) ? said.replace(/\p{Script=Han}+/gu, ' ') : said).replace(FILLER, ' ').replace(/[-‐-―]+/g, ' ');

const formsOf = (spec: MissingLetters, said: string) => [...new Set([dehesitated(said, spec), dehesitated(said)].map(spokenWords))];

// Every way her words cut into accepted answers once the framing is off.
const cutsOf = (forms: readonly string[], found: (words: readonly string[]) => string[] | undefined) => {
  // Taking off the framing only shortens the reply at its ends, so most replies need no more than this look.
  const inside = forms.map((f) => spokenLetters(f.replace(/\p{Script=Han}+/gu, ' ').trim()))
    .some((words) => words.some((_, i) => words.some((__, j) => j > i && found(words.slice(i, j + 1)))));
  return inside ? peeled(forms).flatMap((f) => [found(spokenLetters(f)) ?? []]).filter((cut) => cut.length) : [];
};

/** The accepted letters she named, exactly as she said them, for replies whose reading finds nothing right: the "a" of
 *  "a em" and the "oh" of "oh en" may be the first letter, not an article or a hesitation. Where she says several
 *  accepted answers ("AY AY", "E E, see"), the shortest names the letters (T113). */
export const spelledOut = (spec: MissingLetters | undefined, said: string) => {
  if (!spec) return undefined;
  const accepted = new Set(spec.accepted.map((a) => a.toLowerCase().replace(/[.!?]+$/, '')));
  const found = (words: readonly string[]) => answersIn(words, (w) => accepted.has(w));
  const cuts = cutsOf(formsOf(spec, said), found); // "um" may be the missing letters or a hesitation before them
  // One word spelled from end to end comes first: in "the letters are a ar t" the "are" is no R. Without the words
  // around the letters nothing else counts.
  const whole = (all: readonly string[][]) => all.find(({ length }) => length === 1);
  const cut = whole(cuts) ?? cuts[0] ?? whole(cutsOf(formsOf(spec, unfilled(said)), found));
  return cut && { ...uncertain(cut.reduce((x, y) => (y.length < x.length ? y : x))), letter: true };
};

/** Whether she spells just these letters, also when they are more than the blank takes. */
export const spells = (spec: MissingLetters | undefined, said: string, letters: string) => spelledOut(spec, said)?.candidate === letters;
