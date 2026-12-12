// Pure: Grade 1 crosses ten by 凑十法 (5 + 6: 4 + 6 = 10, 10 + 1 = 11) and 破十法 / 平十法 (16 - 8: 10 - 8 = 2,
// 2 + 6 = 8), never by counting one by one (T53d, the parent's labels of 2026-12-12). These find a calculation in a
// question that crosses ten, and whether an explanation goes through 10.
type Calc = { a: number; op: '+' | '-'; b: number };

const BLANK = String.raw`(?:□|_+|[?？]|[(（] ?[)）])`;
const N = String.raw`(\d{1,2})`;

const crosses = ({ a, op, b }: Calc): boolean =>
  op === '+' ? a < 10 && b < 10 && a + b > 10 : a > 10 && a < 20 && b < 10 && a % 10 < b;

// The calculations a question asks for; a missing number is solved into the one she has to do.
const calcsOf = (question: string): Calc[] => {
  const q = question.replace(/[−－]/g, '-').replace(/＋/g, '+').replace(/[=＝]/g, '=').replace(/\s+/g, ' ');
  const all = (re: string, f: (m: RegExpMatchArray) => Calc) => [...q.matchAll(new RegExp(re, 'g'))].map(f);
  return [
    ...all(String.raw`(?<![\d.])${N} ?([+-]) ?${N}(?![\d.])`, (m) => ({ a: +m[1], op: m[2] as '+' | '-', b: +m[3] })),
    ...all(String.raw`${N} ?- ?${BLANK} ?= ?${N}`, (m) => ({ a: +m[1], op: '-', b: +m[2] })),
    ...all(String.raw`${N} ?\+ ?${BLANK} ?= ?${N}`, (m) => ({ a: +m[2], op: '-', b: +m[1] })),
    ...all(String.raw`${BLANK} ?\+ ?${N} ?= ?${N}`, (m) => ({ a: +m[2], op: '-', b: +m[1] })),
    ...all(String.raw`${BLANK} ?- ?${N} ?= ?${N}`, (m) => ({ a: +m[1], op: '+', b: +m[2] })),
  ];
};

/** The first calculation in the question that crosses ten, as text ("5 + 6"), or null. */
export const crossingOf = (question: string): string | null => {
  const c = calcsOf(question).find(crosses);
  return c ? `${c.a} ${c.op} ${c.b}` : null;
};

// A step that makes 10 ("= 10", "变成 10"), uses 10 ("10 + 3", "3 + 10", "10 再加"), or names the method. Counting on
// past ten ("10、11、12") or comparing with 10 ("10 比 11 小", "左边是 10") does not.
const THROUGH_TEN = [
  /[=＝]\s*10(?![\d.])/, /(?<![\d.])10\s*[+\-−]\s*\d/, /[+＋]\s*10(?![\d.])/,
  /(?:变成|凑成|凑够|凑满)\s*(?:10|十)/, /(?<![\d.])10\s*(?:个●*)?\s*再?[加减添拿]/, /凑十|破十|平十/,
];

/** Whether an explanation goes through 10, as 凑十法 / 破十法 do. */
export const throughTen = (text: string): boolean => THROUGH_TEN.some((re) => re.test(text));
