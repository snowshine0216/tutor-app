// Pure: the words a note search compares. Chinese as pairs of characters, English as lowercased words.
const RUNS = /[\u3400-\u9fff]+|[a-z]+/g;
// Small English words are in every note, so in a question they count only as choices ("is / are").
const STOP = new Set(('a an the and or of to in on at for with from is are am be do does did can will this that these those what where who how '
  + 'i you he she it we they my your his her me him them some any not no yes have has one into there their if then so as all each how many much').split(' '));
const singular = (w: string) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

const pairs = (run: string) => (run.length < 2 ? [run] : [...run].slice(1).map((c, i) => run[i] + c));

export const termsOf = (text: string): string[] =>
  (text.normalize('NFKC').toLowerCase().match(RUNS) ?? []).flatMap((run) => (/^[a-z]/.test(run) ? [singular(run)] : pairs(run)));

// "(a / an)": small words are what is being asked about when the question offers them as choices.
const choiceGroups = (text: string) => (text.normalize('NFKC').match(/\([^()]*\/[^()]*\)/g) ?? []).map(termsOf);

// Single letters are the blanks of "c _ t", not words.
const telling = (t: string) => !STOP.has(t) && !/^[a-z]$/.test(t);

/** The words of a question or skill name that can tell one note from another. */
export const askedTerms = (text: string): string[] => [...termsOf(text).filter(telling), ...choiceGroups(text).flat()];

// "8 + 5", "16 - 8", "11 − ( ) = 3": the first number, the sign and the second number (or the result).
const SUM = /(\d+)\s*([+\-−])\s*(?:\(\s*\)\s*=\s*)?(\d+)/g;

const reachesTen = (a: number, b: number) => a % 10 > 0 && b % 10 > 0 && (a % 10) + (b % 10) >= 10;
const needsBorrow = (a: number, b: number) => a > b && a % 10 < b % 10;

const sumWords = ([, first, sign, second]: RegExpMatchArray) => {
  const [a, b] = [Number(first), Number(second)];
  if (sign !== '+') return needsBorrow(a, b) ? '退位 破十 借十' : '';
  if (!reachesTen(a, b)) return '';
  return a < 10 && b < 10 ? '凑十' : '进位';
};

const CUES: [RegExp, string][] = [
  [/[○〇◯]/, '比大小'],
  [/比.{0,8}[多少]/, '比较 多几 少几'],
  [/\bthan\b/i, '比较'],
  [/[+\-−]\s*(□|\(\s*\))|(□|\(\s*\))\s*[+\-−]/, '分合'],
];

const methodGroups = (question: string): string[][] => {
  const text = question.normalize('NFKC');
  const cued = CUES.filter(([pattern]) => pattern.test(text)).map(([, words]) => words);
  return [...[...text.matchAll(SUM)].map(sumWords), ...cued].map((words) => termsOf(words)).filter((g) => g.length);
};

/** Method words that the calculation or the comparison implies and a skill name such as 比大小 hides. */
export const methodTerms = (question: string): string[] => methodGroups(question).flat();

/** The separate things one question asks for: each method it implies and each set of choices in brackets. */
export const askedParts = (question: string): string[][] => [...methodGroups(question), ...choiceGroups(question)];
