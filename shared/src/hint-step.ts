import { sentenceSpan, sentences } from './hint-span';

// The number is an operand only when a listed operation acts on it and a second operand follows.
const OP = String.raw`(?:去掉|拿走|减去?|加上?|往[前后回]数|除以|乘以|[+\-−×÷]|\b(?:take(?:\s+away)?|subtract|minus|add|plus|count\s+back|count\s+on(?:\s+to)?|divided\s+by|times|less\s+than))`;
const ACTED_ON = new RegExp(`${OP}\\s*(?:the\\s+)?$`, 'i');
const SECOND = String.raw`\s*(?:[个颗只]\s*)?(?:\d+|●+|□|_+|几|多少|\bwhat\b|\bhow\s+many\b)`;
const LEFT_OF = new RegExp(String.raw`^\s*(?:[个颗只]\s*)?(?:[+\-−×÷]|加上?|减去?|乘以|除以|\b(?:plus|minus|times|less\s+than|take\s+away)\b)${SECOND}`, 'i');
const AFTER_SPLIT = /^\s*分成\s*(?:\d+|●+|□|几|多少|和|(?:个)?(?:部分|份|堆|组))/;
const splitOn = (before: string, after: string) =>
  AFTER_SPLIT.test(after) || (/\b(?:split|share|divide)\s+$/i.test(before) && /^\s+into\b/i.test(after))
  || (/(?:分成|分为)\s*$/.test(before) && (/^\s*(?:个)?(?:部分|份|堆|组)/.test(after) || /^\s*和\s*(?:几|多少)/.test(after)))
  || (/\binto\s+$/i.test(before) && (/^\s+(?:equal(?:-sized)?\s+)?(?:parts?|shares?|piles?|groups?)\b/i.test(after)
    || /^\s+and\s+how\s+many\b/i.test(after)));

export const isOperand = (text: string, match: RegExpMatchArray) => {
  const at = match.index ?? 0;
  return ACTED_ON.test(text.slice(0, at)) || LEFT_OF.test(text.slice(at + match[0].length))
    || splitOn(text.slice(0, at), text.slice(at + match[0].length));
};

const QTY = String.raw`(?:\d+|●+)`;
const QTY_AT = /(?<!\d|\d\.|第\s*)\d+(?!\d|\.\d)|●+/g;
const RESULT_FIRST = new RegExp(String.raw`^\s*${QTY}\s*(?:=|是|等于|就是|\b(?:is|equals)\b)`, 'i');
// A spaced dash with a number after it is a minus, not a result mark.
const RESULT_PUNCT = new RegExp(String.raw`(?<![\w-])${QTY}\s*(?:[:：]|[—–]|→|->)`);
const STILL_ASKS = /几|多少|□|_|\bhow\s+many\b|\bwhat\b/i;
const START_FROM = /(?:\bfrom|\bstart(?:ing)?\s+at|从)\s*$/i;
const HAS_STEP = new RegExp(OP, 'i');
const shortStated = (sentence: string) =>
  sentence.length > 0 && sentence.length <= 40 && !STILL_ASKS.test(sentence) && !HAS_STEP.test(sentence)
  && [...sentence.matchAll(QTY_AT)].length > 0;

export const isStart = (text: string, match: RegExpMatchArray) => START_FROM.test(text.slice(0, match.index ?? 0));

const laterOpen = (sentence: string, local: number) =>
  [...sentence.matchAll(QTY_AT)].filter((n) => (n.index ?? 0) > local)
    .some((n) => !isOperand(sentence, n) && !isStart(sentence, n) && !STILL_ASKS.test(sentence.slice(0, n.index)));

export const finishes = (text: string, match: RegExpMatchArray) => {
  const at = match.index ?? 0;
  const { start, sentence, end } = sentenceSpan(text, at);
  if (RESULT_FIRST.test(sentence) || RESULT_PUNCT.test(sentence.slice(0, at - start))) return true;
  if (laterOpen(sentence, at - start)) return true;
  return sentences(text.slice(end)).some(shortStated);
};
