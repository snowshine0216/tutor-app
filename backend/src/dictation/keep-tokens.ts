import { isNumeral } from './keep-numbers';

// Literals are matched before punctuation, including periods, commas and hyphens inside a literal.
const TOKENS = /\p{Script=Latin}*\d+(?:[.,:/-]\d+)*(?:\p{Script=Latin}+\d*)*|\p{Script=Latin}+(?:'\p{Script=Latin}+)*|(?<connector>(?<=\p{Script=Latin}\s*)-(?=\s*\p{Script=Latin}))|°[cC]|[+×÷=\-%‰*\/<>]|(?<sentence>[。.!?;\n\r\u2028\u2029])|(?<clause>[,、])|(?<punctuation>\p{P})|[^\s]/gu;
const NEGATIONS = new Set((
  '不 没 别 未 无 莫 勿 否 非 not no never none nobody nothing without cannot ' +
  'cant dont wont didnt doesnt isnt arent wasnt werent couldnt wouldnt shouldnt havent hasnt hadnt'
).split(' '));

export const isNegation = (token: string): boolean => NEGATIONS.has(token) || token.endsWith("n't");

const correctionPieces = (text: string) =>
  Array.from(text.normalize('NFKC').replace(/[‘’]/g, "'").matchAll(TOKENS));

export const tokenizeCorrection = (text: string) => {
  const tokens: string[] = [];
  const clauseEnds = new Set<number>();
  const sentenceEnds = new Set<number>();
  const breaks = new Set<number>();
  const pieces = correctionPieces(text);
  pieces.forEach(({ 0: raw, groups }, i) => {
    if (groups?.connector) return;
    const boundary = groups?.sentence || groups?.clause;
    if (groups?.sentence) sentenceEnds.add(tokens.length);
    if (boundary && tokens.length) clauseEnds.add(tokens.length);
    const strayMark = /^[%‰*\/]$/u.test(raw) && !isNumeral(pieces[i - 1]?.[0].toLowerCase()) && !isNumeral(pieces[i + 1]?.[0].toLowerCase());
    if (boundary || groups?.punctuation || strayMark) breaks.add(tokens.length);
    else tokens[tokens.length] = raw.toLowerCase();
  });
  if (tokens.length) clauseEnds.add(tokens.length);
  const lineBreaks = pieces.filter(([raw]) => /^[\r\n\u2028\u2029]$/u.test(raw)).length;
  return { tokens, clauseEnds: [...clauseEnds], sentenceEnds, breaks, punctuationCount: pieces.length - tokens.length - lineBreaks };
};

export const crossesSentence = (ends: ReadonlySet<number>, start: number, count: number): boolean => {
  for (const end of ends) if (start < end && end < start + count) return true;
  return false;
};
