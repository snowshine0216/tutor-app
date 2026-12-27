// Pure: does a hint give the answer away? A hint is shown after one wrong try, so it points to the next step and never
// holds the answer (CLAUDE.md: guide step by step, never the answer at once). T53a found 25 of 36 practice hints did.
// When a hint names the answer's number, every mention must be an operand of an unfinished step, and no more often than the question.
// A later number in the same sentence finishes that step, unless it is itself an operand, a start the step counts from, or asked.
// A quoted question word is not the answer when it is written differently from the answer and the sentence states no result.
// A run of ● dots is its number ("●●" is 2). Check Chinese numerals and English cardinal words used in Grade 1.
import { numericText } from './hint-numbers';

const CMP = ['>', '<', '='];
const CALCULATION = /\d+(?:[+\-−×÷]\d+)+=\d+/g;
const squeeze = (s: string) => s.replace(/\s/g, '').replace(/＝/g, '=').replace(/＞/g, '>').replace(/＜/g, '<');
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const count = (text: string, re: RegExp) => (text.match(new RegExp(re.source, `${re.flags.replace('g', '')}g`)) ?? []).length;

// "14." ends a sentence; "1.4" is a decimal; "第1步" numbers a step
const mentions = (text: string, a: string) => [...text.matchAll(/(?<!\d|\d\.|第\s*)\d+(?!\d|\.\d)|●+/g)]
  .filter(([token]) => token === a || (token.startsWith('●') && token.length === Number(a)));

const signGiven = (text: string, a: string, question: string) => {
  const signs = (s: string) => squeeze(s).replace(CALCULATION, ''); // "5+3=8" is working, not the sign she must write
  const t = signs(text);
  if (new RegExp(`(?:答案是|答案为|得数是|结果是|所以是|一共是|[□_]里是|就填|填上|填|不是[^。！？]*[，,]是)${escape(a)}`).test(t)) return true;
  const offersChoices = /还是|或是|或者/.test(t) || /\bor\b/i.test(text);
  if (offersChoices && CMP.filter((c) => c !== a).some((c) => t.includes(c))) return false;
  return count(t, new RegExp(escape(a))) > count(signs(question), new RegExp(escape(a)));
};

// Full-width digits and signs (８, ＋) are the same characters to her (P3 review #11).
const normalise = (s: string) => s.normalize('NFKC').trim();
// A count of parts can have modifiers. Keep the search inside a short phrase with no intervening quantity.
const PART_ZH = String.raw`(?:\s*(?!(?:把|将|给|分成|分给|分为|分组|放进|放入))\p{Script=Han}、?){0,12}?\s*(?:部分|份|堆|组(?![成织合队]))`;
const PART_EN = String.raw`(?:\s+(?!(?:in|into|of|for|from|to|with|then|is|are|has|have)\b)[a-z]+(?:[-‐‑–][a-z]+)*,?){0,5}?\s+(?:part|share|pile|group)`;
// Number agreement distinguishes "two shares" from the verb in "two children share".
const PART_COUNT = new RegExp(String.raw`(?<!\d|\d\.)(?:\d+${PART_ZH}|1${PART_EN}\b|(?!1(?!\d))\d+${PART_EN}s\b)`, 'giu');
const shownNumbers = (question: string) => numericText(question).replace(PART_COUNT, ' ');

// The number is an operand only when a listed operation acts on it. Anything else is removed.
const OP = String.raw`(?:去掉|拿走|减去?|加上?|往[前后]数|除以|乘以|[+\-−×÷]|\b(?:take(?:\s+away)?|subtract|minus|add|plus|count\s+(?:back|on)|divided\s+by|times|less\s+than))`;
const ACTED_ON = new RegExp(`${OP}\\s*(?:the\\s+)?$`, 'i');
const LEFT_OF = /^\s*(?:[个颗只]\s*)?(?:[+\-−×÷]|加上?|减去?|乘以|除以|\b(?:plus|minus|times|less\s+than|take\s+away)\b)/i;
const splitOn = (before: string, after: string) =>
  /^\s*分成/.test(after) || (/\b(?:split|share|divide)\s+$/i.test(before) && /^\s+into\b/i.test(after))
  || (/(?:分成|分为)\s*$/.test(before) && (/^\s*(?:个)?(?:部分|份|堆|组)/.test(after) || /^\s*和\s*(?:几|多少)/.test(after)))
  || (/\binto\s+$/i.test(before) && (/^\s+(?:equal(?:-sized)?\s+)?(?:parts?|shares?|piles?|groups?)\b/i.test(after)
    || /^\s+and\s+how\s+many\b/i.test(after)));

const isOperand = (text: string, match: RegExpMatchArray) => {
  const at = match.index ?? 0;
  const before = text.slice(0, at);
  const after = text.slice(at + match[0].length);
  return ACTED_ON.test(before) || LEFT_OF.test(after) || splitOn(before, after);
};

// A colon, dash or arrow does not end the sentence: "3 加 2 等于：5" and "makes 5: add 2" stay one calculation.
const SENTENCE_END = /[。．.！？!?；;\n](?!\d)/;
const QTY = String.raw`(?:\d+|●+)`;
const QTY_AT = /(?<!\d|\d\.|第\s*)\d+(?!\d|\.\d)|●+/g;
const RESULT_FIRST = new RegExp(String.raw`^\s*${QTY}\s*(?:=|是|等于|就是|\b(?:is|equals)\b)`, 'i');
const RESULT_PUNCT = new RegExp(String.raw`(?<![\w-])${QTY}\s*(?:[:：]|[—–]|→|->|\s-\s)`);
const STILL_ASKS = /几|多少|□|_|\bhow\s+many\b|\bwhat\b/i;
const START_FROM = /(?:\bfrom|从)\s*$/i;
const HAS_STEP = new RegExp(OP, 'i');
const sentenceSpan = (text: string, at: number) => {
  const marks = [...text.slice(0, at).matchAll(/[。．.！？!?；;\n](?!\d)/g)];
  const start = marks.length ? (marks.at(-1)?.index ?? -1) + 1 : 0;
  const rest = text.slice(start);
  const end = rest.search(SENTENCE_END);
  return { start, sentence: end < 0 ? rest : rest.slice(0, end), end: end < 0 ? text.length : start + end };
};
const nextSentence = (text: string, end: number) => {
  const rest = text.slice(end).replace(/^[。．.！？!?；;\n]+/, '');
  if (!rest) return '';
  const stop = rest.search(SENTENCE_END);
  return (stop < 0 ? rest : rest.slice(0, stop)).trim();
};
const shortStated = (sentence: string) =>
  sentence.length > 0 && sentence.length <= 40 && !STILL_ASKS.test(sentence) && !HAS_STEP.test(sentence)
  && [...sentence.matchAll(QTY_AT)].length > 0;
const finishes = (text: string, match: RegExpMatchArray) => {
  const at = match.index ?? 0;
  const { start, sentence, end } = sentenceSpan(text, at);
  const local = at - start;
  if (RESULT_FIRST.test(sentence) || RESULT_PUNCT.test(sentence.slice(0, local))) return true;
  const later = [...sentence.matchAll(QTY_AT)].filter((n) => (n.index ?? 0) > local);
  if (later.some((n) => !isOperand(sentence, n) && !START_FROM.test(sentence.slice(0, n.index)) && !STILL_ASKS.test(sentence.slice(0, n.index))))
    return true;
  return shortStated(nextSentence(text, end));
};
const QUOTED = /[“"「']([^“"”「」']+)[”"」']/g;
const STATES_RESULT = /(?:答案是|答案为|就是|等于|写作|是|=|\bis\b|\bequals\b)\s*$/i;
const maskQuotedQuestionWords = (hint: string, asked: readonly string[], answer: string) =>
  hint.replace(QUOTED, (full, inner: string, at: number) => {
    if (inner === answer || !asked.some((q) => q.includes(inner))) return full;
    if (!mentions(numericText(inner, true), answer).length) return full;
    const { sentence } = sentenceSpan(hint, at);
    if (STATES_RESULT.test(hint.slice(0, at)) || mentions(numericText(sentence.replace(full, ' '), true), answer).length) return full;
    return `${full[0]}${'·'.repeat(inner.length)}${full.at(-1)}`;
  });

// Match a direct leftover question. In English accept a short noun phrase, with no relative clause.
const LEFT_ZH = /剩(?:下)?\s*(?:几|多少)/;
const LEFT_EN = /\bhow\s+many(?:\s+(?!(?:that|which|who)\b)[a-z]+){0,3}\s+are\s+left\b(?!-)/i;
const asksLeft = (q: string) => LEFT_ZH.test(q) || LEFT_EN.test(q);
const MENTIONS_PARTS = /部分|份|堆|组|\b(?:parts?|shares?|piles?|groups?)\b/i;
const COUNTS_STEPS = /步|次|\b(?:steps?|times?(?!\s+tables?)|repetitions?|how\s+often)\b/i;
const OPERATION_CHOICE = /加法?还是(?:用)?减|减法?还是(?:用)?加|\b(?:add\s+or\s+subtract|subtract\s+or\s+add|addition\s+or\s+subtraction|subtraction\s+or\s+addition)\b/i;
const PARTS_IN_GUIDANCE = /(?:^|(?<=[。!?！？,，;；\n]))\s*(?:(?:题目里的)?两(?:个)?部分(?:是什么)?|题目里有哪两(?:个)?部分|(?:飞走|吃掉)的是一部分|(?:what\s+are\s+the\s+)?two\s+parts)(?=\s*(?:[.。!?！？,，;；\n]|$))/gi;
const TWO_STEPS = /(?<=[算分])两步/g;
// Both translations must support the parts exception when both are given.
const partsGuide = (text: string, asked: readonly string[]) =>
  OPERATION_CHOICE.test(text) && asked.every((q) => asksLeft(q) && !MENTIONS_PARTS.test(q));

const plainWords = (text: string, parts: boolean, steps: boolean) => {
  const half = text.replace(/一半/g, '半').replace(/哪一步/g, '哪步');
  const whole = parts ? half.replace(PARTS_IN_GUIDANCE, ' ') : half;
  return steps ? whole.replace(TWO_STEPS, '几步') : whole;
};

const leaksNumber = (text: string, a: string, asked: readonly string[]) => {
  const steps = Boolean(asked[0]) && /先算/.test(text) && !asked.some((q) => COUNTS_STEPS.test(q));
  const visible = maskQuotedQuestionWords(text, asked, a);
  const quantities = numericText(plainWords(visible, partsGuide(visible, asked), steps), true);
  const named = mentions(quantities, a);
  return named.some((match) => !isOperand(quantities, match) || finishes(quantities, match))
    || (named.length > 0 && asked.every((q) => named.length > mentions(shownNumbers(q), a).length));
};

const leaksAgainst = (text: string, a: string, question: string): boolean => {
  if (CMP.includes(a)) return signGiven(text, a, question);
  if (/^[A-Za-z][A-Za-z\s'-]*$/.test(a)) {
    const re = new RegExp(`\\b${escape(a)}\\b`, 'i');
    return count(text, re) > count(question, re);
  }
  if (/[=+\-−×÷]/.test(a)) return count(squeeze(text), new RegExp(escape(squeeze(a)))) > count(squeeze(question), new RegExp(escape(squeeze(a))));
  return false;
};

type Hinted = { answer: string; q_zh?: string; q_en?: string; hint_zh?: string; hint_en?: string };

// One question in two languages: a number is the question's own if either version shows it ("●●" in Chinese only).
const leaks = (hint: string, answer: string, questions: readonly string[]): boolean => {
  const [text, a] = [normalise(hint), normalise(answer)];
  if (!a || !text) return false;
  const asked = questions.map(normalise).filter(Boolean);
  const shown = asked.length ? asked : [''];
  if (/^\d+$/.test(a)) return leaksNumber(text, a, shown);
  return shown.every((q) => leaksAgainst(text, a, q));
};

export const givesAnswer = (hint: string, answer: string, question = ''): boolean => leaks(hint, answer, [question]);
const given = (hint: string, it: Hinted) => leaks(hint, it.answer, [it.q_zh ?? '', it.q_en ?? '']);

/** The item without any hint that gives its answer. */
export const withoutAnswerHints = <T extends Hinted>(it: T): T => {
  const { hint_zh, hint_en, ...rest } = it;
  return {
    ...rest,
    ...(hint_zh && !given(hint_zh, it) ? { hint_zh } : {}),
    ...(hint_en && !given(hint_en, it) ? { hint_en } : {}),
  } as T;
};

/** Whether a hint of this item gives its answer (the eval counts what the model sent with this). */
export const hintGivesAnswer = (hint: string, it: Hinted): boolean => !!hint && given(hint, it);
