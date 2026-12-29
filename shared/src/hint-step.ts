import { qtyAt, sentenceSpan, sentences } from './hint-span';

// The number is an operand only when a listed operation acts on it and a second operand follows.
// "count on to N" ends at N, so N is the result, not an operand.
const OP = String.raw`(?:去掉|拿走|减去?|加上?|往[前后回]数|除以|乘以|[+\-−×÷]|\b(?:take(?:\s+away)?|subtract|minus|add|plus|count\s+back|count\s+on(?!\s+to)|divided\s+by|times|less\s+than))`;
const ACTED_ON = new RegExp(`${OP}\\s*(?:the\\s+)?$`, 'i');
const SECOND = String.raw`\s*(?:[个颗只]\s*)?(?:\d+|●+|□|_+|几|多少|\bwhat\b|\bhow\s+many\b)`;
const LEFT_OF = new RegExp(String.raw`^\s*(?:[个颗只]\s*)?(?:[+\-−×÷]|加上?|减去?|乘以|除以|\b(?:plus|minus|times|less\s+than|take\s+away)\b)${SECOND}`, 'i');
const AFTER_SPLIT = /^\s*分成\s*(?:\d+|●+|□|几|多少|和|(?:个)?(?:部分|份|堆|组))/;
const splitOn = (before: string, after: string) =>
  AFTER_SPLIT.test(after) || (/\b(?:split|share|divide)\s+$/i.test(before) && /^\s+into\b/i.test(after))
  || (/(?:分成|分为)\s*$/.test(before) && (/^\s*(?:个)?(?:部分|份|堆|组)/.test(after) || /^\s*和\s*(?:几|多少)/.test(after)))
  || (/\binto\s+$/i.test(before) && (/^\s+(?:equal(?:-sized)?\s+)?(?:parts?|shares?|piles?|groups?)\b/i.test(after)
    || /^\s+and\s+how\s+many\b/i.test(after)));

// “再把个位的4加上去”, “把飞走的1只划掉”: 把 and the number share a phrase with no other quantity or stop.
const PUT_BEFORE = /[把将](?:(?!答案|得数|结果)[\p{Script=Han}]){0,6}\s*$/u;
const PUT_AFTER = /^\s*(?:[个颗只]\s*)?(?:加上去|加进去|拿走|去掉|划掉|减掉)/;
const putWith = (before: string, after: string) => PUT_BEFORE.test(before) && PUT_AFTER.test(after);

export const isOperand = (text: string, match: RegExpMatchArray) => {
  const at = match.index ?? 0;
  const [before, after] = [text.slice(0, at), text.slice(at + match[0].length)];
  return ACTED_ON.test(before) || LEFT_OF.test(after) || splitOn(before, after) || putWith(before, after);
};

const QTY = String.raw`(?:\d+|●+)`;
// A spaced dash with a number after it is a minus, not a result mark.
const RESULT_PUNCT = new RegExp(String.raw`(?<![\w-])${QTY}\s*(?:[:：]|[—–]|→|->)`);
const STILL_ASKS = /几|多少|□|_|\bhow\s+many\b|\bwhat\b/i;
const START_FROM = /(?:\bfrom|\bstart(?:ing)?\s+at|从)\s*$/i;
const HAS_STEP = new RegExp(`${OP}|\\bcount\\s+on\\s+to\\b`, 'i');
const STATED_TAIL = /就是答案|是答案|就对了|\bis the answer\b|\bis right\b/i;
const shortStated = (sentence: string) =>
  sentence.length > 0 && sentence.length <= 40 && !STILL_ASKS.test(sentence) && !HAS_STEP.test(sentence)
  && qtyAt(sentence).length > 0;

export const isStart = (text: string, match: RegExpMatchArray) => START_FROM.test(text.slice(0, match.index ?? 0));
// The end of "count on to N", "count up to N" or “数到 N” does not finish an earlier start such as "Start at 5". After "Add 5" it does: 5 is what she must find.
const COUNT_END = /(?:\bcount\s+(?:on|up)\s+to|数到)\s*$/i;
const isCountEnd = (text: string, match: RegExpMatchArray) => COUNT_END.test(text.slice(0, match.index ?? 0));

const laterOpen = (sentence: string, local: number, started: boolean) =>
  qtyAt(sentence).filter((n) => (n.index ?? 0) > local)
    .some((n) => !isOperand(sentence, n) && !isStart(sentence, n) && !(started && isCountEnd(sentence, n))
      && !STILL_ASKS.test(sentence.slice(0, n.index)));

export const finishes = (text: string, match: RegExpMatchArray) => {
  const at = match.index ?? 0;
  const { start, sentence, end } = sentenceSpan(text, at);
  if (RESULT_PUNCT.test(sentence.slice(0, at - start))) return true;
  if (STATED_TAIL.test(sentence.slice(at - start + match[0].length))) return true;
  if (laterOpen(sentence, at - start, isStart(text, match))) return true;
  return sentences(text.slice(end)).some(shortStated);
};
