// F03: every word some closed list of the code treats specially, read from the lists' own source.
import { readFileSync } from 'node:fs';

const SHARED = '../../../../shared/src/';
const LISTS: ReadonlyArray<readonly [file: string, names: readonly string[]]> = [
  [`${SHARED}letter-clean.ts`, ['LETTER_NAMES', 'NOT_ANSWER', 'EN_LEAD', 'EN_TAIL', 'LEAD_EN', 'TAIL_EN']],
  [`${SHARED}reading-fill-wrong.ts`, ['FILLER_WORDS', 'HOMOPHONES']],
  ['./reading.ts', ['TRAILING_NEXT']],
  ['./reading-action.ts', ['AFFIRMATION', 'DECLINE', 'REREAD', 'CLEAR_SKIP']],
  ['./letter-reply.ts', ['NAV', 'YES', 'NO', 'REFUSAL']],
  ['./letter-confirm.ts', ['ASKING_YES']],
  ['../../brain/reading-intent.ts', ['needsHelp', 'asksMethod']],
];
// Written as patterns in the code (u+m+), or grammar rather than a list.
const MORE = ['um', 'uh', 'hmm', 'er', 'ah', 'huh', 'an', 'the', 'help', 'again', 'good'];

const declared = (source: string, name: string) => {
  const from = source.search(new RegExp(`const ${name}\\b`));
  if (from < 0) throw new Error(`no list ${name}`);
  return source.slice(source.indexOf('=', from), source.indexOf(';\n', from));
};

const wordsOf = (text: string) => text.replace(/\\[a-z]/gi, ' ').replace(/\/[giu]+\b/g, ' ').toLowerCase().match(/[a-z]{2,}/g) ?? [];

export const SPECIAL_WORDS: readonly string[] = [...new Set([...MORE, ...LISTS.flatMap(([file, names]) => {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  return names.flatMap((name) => wordsOf(declared(source, name)));
})])].sort();
