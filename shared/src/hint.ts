// Pure: does a hint give the answer away? A hint is shown after one wrong try, so it points to the next step and never
// holds the answer (CLAUDE.md: guide step by step, never the answer at once). T53a found 25 of 36 practice hints did.
// A hint gives the answer when it names it more often than the question does: in "□ + 2 = 4" (answer 2) the hint
// "去掉 2 个" repeats an operand (T53c live run). A run of ● dots in the question is its number ("●●" is 2).
// Check Chinese numerals and English cardinal words used in Grade 1.
import { chineseToNum } from './numerals';

const CMP = ['>', '<', '='];
const CALCULATION = /\d+(?:[+\-−×÷]\d+)+=\d+/g;
const squeeze = (s: string) => s.replace(/\s/g, '').replace(/＝/g, '=').replace(/＞/g, '>').replace(/＜/g, '<');
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const count = (text: string, re: RegExp) => (text.match(new RegExp(re.source, `${re.flags.replace('g', '')}g`)) ?? []).length;
const dotRuns = (question: string, n: number) => (question.match(/●+/g) ?? []).filter((run) => run.length === n).length;

// "答案是 4" / "填 4" says the answer even when the question shows 4 as an operand (P3 review #11).
const SAYS = (a: string) => new RegExp(`(?:答案是|答案为|得数是|结果是|所以是|一共是|[□_]\\s*里是|就填|填上|填)\\s*${a}(?!\\d|\\.\\d)`);

// "14." ends a sentence; "1.4" is a decimal; "第1步" numbers a step
const mentions = (text: string, a: string) =>
  count(text, new RegExp(`(?<!\\d|\\d\\.|第\\s*)${a}(?!\\d|\\.\\d)`)) + dotRuns(text, Number(a));
const numberGiven = (text: string, a: string, question: string) => SAYS(a).test(text) || mentions(text, a) > mentions(question, a);

const signGiven = (text: string, a: string, question: string) => {
  const signs = (s: string) => squeeze(s).replace(CALCULATION, ''); // "5+3=8" is working, not the sign she must write
  const t = signs(text);
  if (SAYS(escape(a)).test(t) || new RegExp(`(?:不是[^。！？]*[，,]是|所以是)${escape(a)}`).test(t)) return true;
  const offersChoices = /还是|或是|或者/.test(t) || /\bor\b/i.test(text);
  if (offersChoices && CMP.filter((c) => c !== a).some((c) => t.includes(c))) return false;
  return count(t, new RegExp(escape(a))) > count(signs(question), new RegExp(escape(a)));
};

// Full-width digits and signs (８, ＋) are the same characters to her (P3 review #11).
const normalise = (s: string) => s.normalize('NFKC').trim();
// Keep idioms such as 一共/比一比 and words such as 两边 intact. They do not name a numeric quantity.
// “一对一对” and “one by one” describe a method. “一份是几” asks for the size of a share.
const quantities = (s: string) => s.replace(/(?:用●)?一对一对/g, '成对')
  .replace(/一份(?=是几|有几|是多少)/g, '每份').replace(/\bone[\s-]+by[\s-]+one\b/gi, 'in turn');
const ENGLISH_NUMBERS = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const DIGITS = ENGLISH_NUMBERS.slice(0, 9).join('|');
const ENGLISH_NUMBER = new RegExp(`\\b(?:(?:one|a)[\\s-]+hundred|(?:${TENS.join('|')})(?:[\\s-]+(?:${DIGITS}))?|${ENGLISH_NUMBERS.join('|')})\\b`, 'gi');
const englishValue = (words: string): number => {
  if (/hundred$/i.test(words)) return 100;
  const [first = '', unit = ''] = words.toLowerCase().split(/[\s-]+/);
  const tens = (TENS.indexOf(first) + 2) * 10;
  return TENS.includes(first) ? tens + ENGLISH_NUMBERS.indexOf(unit) + 1 : ENGLISH_NUMBERS.indexOf(first) + 1;
};
const ONE_PRONOUN = /\b(?:the|other|which|this|that|each|any|first|last|next|same)\s+$/i;
const ONE_AMOUNT = /\b(?:only|just|exactly|at\s+(?:least|most)|(?:there|answer|result)\s+(?:is|was)|(?:have|has|need|give|take|add|subtract|remove|leave|count)(?:\s+(?:out|away|back|on))?)\s+$/i;
// A noun or quantity phrase can follow "one". These continuations instead refer to an item ("one is 4", "one of").
const AFTER_ONE = /^\s+(?:(?:is|was)\s+left\b|(?!(?:is|was|has|had|can|could|will|would|should|might|may|must|does|did|of|for|from|to|by|at|that|which|who|in|on|with|than|before|after|and|or)\b)[a-z])/i;
// "One is 4" and "One of the cards" open a sentence about a thing.
const ONE_THING = new RegExp(`^\\s+(?:of\\s+the\\b|(?:is|was|has)\\s+(?:\\d|(?:${ENGLISH_NUMBERS.slice(1).join('|')})\\b))`, 'i');
const namesThing = (before: string, after: string) => /(?:^|[.!?]\s*)$/.test(before) && ONE_THING.test(after);
const surelyOne = (before: string, after: string) => ONE_AMOUNT.test(before) || AFTER_ONE.test(after) || (!before && /^[.!?]*$/.test(after));
// A doubtful "one" counts in a hint and does not count in a question, so doubt never excuses the answer.
const englishNumber = (doubtful: boolean) => (word: string, at: number, text: string) => {
  const n = englishValue(word);
  const before = text.slice(0, at);
  if (n !== 1) return String(n);
  const after = text.slice(at + word.length);
  if (ONE_PRONOUN.test(before) || namesThing(before, after)) return word;
  return doubtful || surelyOne(before, after) ? '1' : word;
};
const chineseNumber = (word: string, at: number, text: string) => {
  const after = text.slice(at + word.length);
  if (word.length === 1 && /^[起样边共些般定直下看想试遍比数]/.test(after)) return word;
  return String(chineseToNum(word));
};
const numericText = (s: string, inHint = false) => quantities(s)
  .replace(ENGLISH_NUMBER, englishNumber(inHint)).replace(/[零〇一二两三四五六七八九十百]+/g, chineseNumber);

// A count of parts names the split, regardless of its wording. Only the amounts in those parts are shown.
const PART_ZH = String.raw`\s*(?:个\s*)?(?:(?:不|相|平)?(?:等|同|均|大|小|1样多?|一样多?|同样多?)的?\s*){0,3}(?:部分|份|堆|组)`;
const PART_EN = String.raw`\s+(?:(?:un)?equal\s+|(?:same|different|even|small|big|large|smaller|bigger|other|new|little)\s+){0,2}(?:parts?|shares?|piles?|groups?)\b`;
const PART_COUNT = new RegExp(String.raw`(?<!\d|\d\.)\d+(?:${PART_ZH}|${PART_EN})`, 'gi');
const shownNumbers = (question: string) => numericText(question).replace(PART_COUNT, ' ');

// Match a direct leftover question. In English accept a short noun phrase, with no relative clause.
const LEFT_ZH = /剩(?:下)?\s*(?:几|多少)/;
const LEFT_EN = /\bhow\s+many(?:\s+(?!(?:that|which|who)\b)[a-z]+){0,3}\s+are\s+left\b(?!-)/i;
const asksLeft = (q: string) => LEFT_ZH.test(q) || LEFT_EN.test(q);
const MENTIONS_PARTS = /部分|份|堆|组|\b(?:parts?|shares?|piles?|groups?)\b/i;
const COUNTS_STEPS = /步|次|\bsteps?\b|\bhow\s+many\b[^.!?]*\btimes\b/i;
const NAMES_RESULT = /答案|得数|结果|\b(?:answer|result)\b/i;
const OPERATION_CHOICE = /加法?还是(?:用)?减|减法?还是(?:用)?加|\b(?:add\s+or\s+subtract|subtract\s+or\s+add|addition\s+or\s+subtraction|subtraction\s+or\s+addition)\b/i;
const PARTS_IN_GUIDANCE = /[一两]个?部分|\btwo\s+parts\b/gi;
// T156: a lost hint costs less than a leak. Both translations must support the parts exception when both are given.
const plainWords = (text: string, asked: readonly string[]) => {
  const parts = OPERATION_CHOICE.test(text) && !NAMES_RESULT.test(text) && asked.every((q) => asksLeft(q) && !MENTIONS_PARTS.test(q));
  const steps = /先算/.test(text) && asked.every((q) => q && !COUNTS_STEPS.test(q));
  const half = text.replace(/一半/g, '半').replace(/哪一步/g, '哪步');
  const whole = parts ? half.replace(PARTS_IN_GUIDANCE, ' ') : half;
  return steps ? whole.replace(/(?<=[算分])两步/g, '几步') : whole;
};

const leaksNumber = (text: string, a: string, asked: readonly string[]) => {
  const numeric = numericText(text, true);
  // An exception applies only when the hint names the answer nowhere else.
  return asked.every((q) => numberGiven(numeric, a, shownNumbers(q)))
    && mentions(numericText(plainWords(text, asked), true), a) > 0;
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
