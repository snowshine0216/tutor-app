import { isChineseNumeral, markNumerals, normalizeForNumbers } from './keep-numbers';

// Literals are matched before punctuation, including leading decimals and hyphens inside a literal.
const TOKENS = /(?:\p{Script=Latin}*\d+|(?<!\.)\.\d+)(?:[.,:/-]\d+)*(?:\p{Script=Latin}+\d*)*|\p{Script=Latin}+(?:'\p{Script=Latin}+)*|(?<connector>(?<=\p{Script=Latin}\s*)-(?=\s*\p{Script=Latin}))|°[cC]|[+×÷=\-%‰*\/<>]|(?<sentence>[。.!?;\n\r\u2028\u2029])|(?<clause>[,、])|(?<punctuation>\p{P})|[^\s]/gu;
const NEGATIONS = new Set((
  '不 没 别 未 无 莫 勿 否 非 not no never none nobody nothing without cannot ' +
  'cant dont wont didnt doesnt isnt arent wasnt werent couldnt wouldnt shouldnt havent hasnt hadnt'
).split(' '));

export const isNegation = (token: string): boolean => NEGATIONS.has(token) || token.endsWith("n't");

const correctionPieces = (text: string) =>
  Array.from(normalizeForNumbers(text).matchAll(TOKENS));

const isChineseNumPiece = (raw: string | undefined, isNum: boolean): boolean =>
  raw !== undefined && isNum && (isChineseNumeral(raw) || raw === '○');

const splitBySpace = (prev: RegExpMatchArray | undefined, curr: RegExpMatchArray, prevNum: boolean, currNum: boolean): boolean => {
  if (!prev) return false;
  const separated = (prev.index ?? 0) + prev[0].length < (curr.index ?? 0);
  return separated && isChineseNumPiece(prev[0], prevNum) && isChineseNumPiece(curr[0], currNum);
};

type TokenState = {
  tokens: string[]; numerals: boolean[];
  clauseEnds: Set<number>; sentenceEnds: Set<number>; breaks: Set<number>;
};

const addPiece = (state: TokenState, pieces: readonly RegExpMatchArray[], pieceNumerals: readonly boolean[], i: number) => {
  const { 0: raw, groups } = pieces[i];
  if (groups?.connector) return;
  const boundary = groups?.sentence || groups?.clause;
  if (groups?.sentence) state.sentenceEnds.add(state.tokens.length);
  if (boundary && state.tokens.length) state.clauseEnds.add(state.tokens.length);
  const strayMark = /^[%‰*\/]$/u.test(raw) && !pieceNumerals[i - 1] && !pieceNumerals[i + 1];
  if (boundary || groups?.punctuation || strayMark) { state.breaks.add(state.tokens.length); return; }
  if (splitBySpace(pieces[i - 1], pieces[i], pieceNumerals[i - 1], pieceNumerals[i])) state.breaks.add(state.tokens.length);
  state.tokens[state.tokens.length] = raw.toLowerCase();
  state.numerals[state.numerals.length] = pieceNumerals[i];
};

export const tokenizeCorrection = (text: string) => {
  const state: TokenState = { tokens: [], numerals: [], clauseEnds: new Set(), sentenceEnds: new Set(), breaks: new Set() };
  const pieces = correctionPieces(text);
  const pieceNumerals = markNumerals(pieces.map(([raw]) => raw));
  pieces.forEach((_, i) => addPiece(state, pieces, pieceNumerals, i));
  if (state.tokens.length) state.clauseEnds.add(state.tokens.length);
  const lineBreaks = pieces.filter(([raw]) => /^[\r\n\u2028\u2029]$/u.test(raw)).length;
  return {
    tokens: state.tokens, numerals: state.numerals, clauseEnds: [...state.clauseEnds],
    sentenceEnds: state.sentenceEnds, breaks: state.breaks, punctuationCount: pieces.length - state.tokens.length - lineBreaks,
  };
};

export const crossesSentence = (ends: ReadonlySet<number>, start: number, count: number): boolean => {
  for (const end of ends) if (start < end && end < start + count) return true;
  return false;
};
