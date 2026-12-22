// F03: speech recognition writes a spoken letter name as a word ("u" is heard as "you"). Pure.
const LETTER_NAMES = new Map([
  ['pea', 'p'], ['pee', 'p'], ['bee', 'b'], ['bea', 'b'], ['see', 'c'], ['sea', 'c'], ['tea', 't'], ['tee', 't'],
  ['jay', 'j'], ['kay', 'k'], ['queue', 'q'], ['cue', 'q'], ['why', 'y'], ['eye', 'i'], ['oh', 'o'], ['you', 'u'], ['are', 'r'],
]);

// Speech text ends in punctuation ("You.", "Sea。"); only the word matters here.
const bare = (heard: string) => heard.toLowerCase().replace(/[.。!！\s]+$/, '');

export const letterNamed = (heard: string): string | undefined => LETTER_NAMES.get(bare(heard));

// A printed pattern is only letters and underscores (the masks of a missing-letters blank).
const fitsPattern = (word: string, pattern: string) =>
  new RegExp(`^${pattern.toLowerCase().replace(/_+/g, '[a-z]+')}$`).test(bare(word));

/** What to confirm for an uncertain fill: the letter a heard name stands for, unless the word itself fits the pattern. */
export const uncertainFill = (pattern: string | undefined, heard: string) => {
  const letter = letterNamed(heard);
  const named = letter && pattern && !fitsPattern(heard, pattern);
  return { kind: 'confirm' as const, reason: 'uncertain' as const, ...(named ? { candidate: letter, letter: true } : { candidate: heard }) };
};
