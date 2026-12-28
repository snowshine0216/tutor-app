// Numeric literals and arithmetic marks take precedence over ordinary punctuation.
const TOKENS = /\d+(?:[.,:/-]\d+)*|\p{Script=Latin}+(?:'\p{Script=Latin}+)*|([。、.!?;,\n\r\u2028\u2029])|[+×÷=\-]|[^\s\p{P}]/gu;
const NUMBER = /^(?:\d|[零〇一二两俩三仨四五六七八九十百千万亿半几]$)/u;
const OPERATORS = /^[加减乘除+×÷=\-]$/u;
const ENGLISH_NUMBERS = new Set((
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty ' +
  'thirty forty fifty sixty seventy eighty ninety hundred thousand half first second third fourth fifth sixth seventh eighth ninth tenth'
).split(' '));

export const tokenizeCorrection = (text: string) => {
  const tokens: string[] = [];
  const clauseEnds: number[] = [];
  for (const [token, boundary] of text.normalize('NFKC').matchAll(TOKENS)) {
    if (boundary) {
      if (tokens.length > (clauseEnds.at(-1) ?? 0)) clauseEnds[clauseEnds.length] = tokens.length;
    } else {
      tokens[tokens.length] = token.toLowerCase();
    }
  }
  if (tokens.length > (clauseEnds.at(-1) ?? 0)) clauseEnds[clauseEnds.length] = tokens.length;
  return { tokens, clauseEnds };
};

const numeral = (token: string | undefined): boolean =>
  token !== undefined && (NUMBER.test(token) || ENGLISH_NUMBERS.has(token));

export const protectedToken = (tokens: readonly string[], at: number): boolean => {
  const token = tokens[at];
  return numeral(token) || OPERATORS.test(token)
    || ((token === '点' || token === '分') && (numeral(tokens[at - 1]) || numeral(tokens[at + 1])));
};
