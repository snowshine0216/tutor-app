import { isNumeral } from './keep-numbers';

// Literals are matched before punctuation, including periods, commas and hyphens inside a literal.
const TOKENS = /\p{Script=Latin}*\d+(?:[.,:/-]\d+)*(?:\p{Script=Latin}+\d*)*|\p{Script=Latin}+(?:'\p{Script=Latin}+)*|(?<connector>(?<=\p{Script=Latin}\s*)-(?=\s*\p{Script=Latin}))|°[cC]|[+×÷=\-%‰]|(?<boundary>[。.!?;,、\n\r\u2028\u2029])|(?<punctuation>\p{P})|[^\s]/gu;
const NEGATIONS = new Set('不 没 别 未 无 莫 勿 not no never none nobody nothing without cannot'.split(' '));

export const isNegation = (token: string): boolean => NEGATIONS.has(token) || token.endsWith("n't");

export const tokenizeCorrection = (text: string) => {
  const tokens: string[] = [];
  const clauseEnds = new Set<number>();
  const breaks = new Set<number>();
  const normalized = text.normalize('NFKC').replace(/[‘’]/g, "'");
  const pieces = Array.from(normalized.matchAll(TOKENS));
  pieces.forEach(({ 0: raw, groups }, i) => {
    if (groups?.connector) return;
    if (groups?.boundary && tokens.length) clauseEnds.add(tokens.length);
    const strayPercent = /^[%‰]$/u.test(raw) && !isNumeral(pieces[i - 1]?.[0].toLowerCase()) && !isNumeral(pieces[i + 1]?.[0].toLowerCase());
    if (groups?.boundary || groups?.punctuation || strayPercent) breaks.add(tokens.length);
    else tokens[tokens.length] = raw.toLowerCase();
  });
  if (tokens.length) clauseEnds.add(tokens.length);
  return { tokens, clauseEnds: [...clauseEnds], breaks };
};
