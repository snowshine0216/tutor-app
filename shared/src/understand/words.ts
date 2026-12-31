// Drop a key word that is not in the question, is only a number or a sign, is the answer, or whose Chinese gives the answer.
export type KeyWord = { word: string; meaning: string };

export type WordSource = {
  sentence: string;
  options: readonly string[];
  keywords: readonly KeyWord[];
  answer: string;
};

const OPTION_PREFIX = /^\s*[(（]?([A-H])[.、)）:：]\s*/i;
export const stripOptionLetter = (text: string): string => text.replace(OPTION_PREFIX, '').trim();

const fold = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const han = (text: string) => /\p{Script=Han}/u.test(text);

const standsIn = (word: string, haystack: string): boolean => {
  const needle = fold(word);
  const hay = fold(haystack);
  if (!needle || !hay) return false;
  if (han(needle)) return hay.includes(needle);
  const body = needle.split(' ').map(escape).join('\\s+');
  return new RegExp(`(?:^|[^a-z0-9])${body}(?:$|[^a-z0-9])`, 'i').test(hay);
};

export const wordStandsIn = (word: string, sentence: string, options: readonly string[] = []) =>
  standsIn(word, sentence) || options.some((option) => standsIn(word, option));

const inQuestion = wordStandsIn;

const isAnswerWord = (word: string, answer: string): boolean => {
  const w = fold(word);
  const raw = fold(answer);
  const stripped = fold(stripOptionLetter(answer));
  return Boolean(w) && ((Boolean(raw) && w === raw) || (Boolean(stripped) && w === stripped));
};

const givesAnswer = (text: string, answer: string): boolean => {
  const raw = fold(answer);
  const stripped = fold(stripOptionLetter(answer));
  return [raw, stripped].some((key) => Boolean(key) && (fold(text) === key || standsIn(key, text)));
};

const accept = (seen: Set<string>, source: WordSource) => (item: KeyWord): KeyWord[] => {
  const id = fold(item.word);
  if (!/\p{L}/u.test(id) || seen.has(id) || !inQuestion(item.word, source.sentence, source.options)) return [];
  if (isAnswerWord(item.word, source.answer) || givesAnswer(item.meaning, source.answer)) return [];
  seen.add(id);
  return [{ word: item.word.trim(), meaning: item.meaning.trim() }];
};

export { isAnswerWord };

export const MAX_KEY_WORDS = 20;

export function keepKeyWords(source: WordSource): KeyWord[] {
  const seen = new Set<string>();
  return source.keywords.flatMap(accept(seen, source)).slice(0, MAX_KEY_WORDS);
}
