// Pure: does a hint give the answer away? A hint is shown after one wrong try, so it points to the next step and never
// holds the answer (CLAUDE.md: guide step by step, never the answer at once). T53a found 25 of 36 practice hints did.
// A hint gives the answer when it states it or names it more often than the question does. In "□ + 2 = 4" (answer 2) the hint
// "去掉 2 个" repeats an operand (T53c live run). A run of ● dots in the question is its number ("●●" is 2).
// Check Chinese numerals and English cardinal words used in Grade 1.
import { numericText } from './hint-numbers';

const CMP = ['>', '<', '='];
const CALCULATION = /\d+(?:[+\-−×÷]\d+)+=\d+/g;
const squeeze = (s: string) => s.replace(/\s/g, '').replace(/＝/g, '=').replace(/＞/g, '>').replace(/＜/g, '<');
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const count = (text: string, re: RegExp) => (text.match(new RegExp(re.source, `${re.flags.replace('g', '')}g`)) ?? []).length;
const dotRuns = (question: string, n: number) => (question.match(/●+/g) ?? []).filter((run) => run.length === n).length;

// Direct instructions to enter a value also give it away.
const SAYS = (a: string) => new RegExp(`(?:答案是|答案为|得数是|结果是|所以是|一共是|[□_]\\s*里是|就填|填上|填)\\s*${a}(?!\\d|\\.\\d)`);

// "14." ends a sentence; "1.4" is a decimal; "第1步" numbers a step
const mentions = (text: string, a: string) =>
  count(text, new RegExp(`(?<!\\d|\\d\\.|第\\s*)${a}(?!\\d|\\.\\d)`)) + dotRuns(text, Number(a));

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
// A count of parts can have modifiers. Keep the search inside a short phrase with no intervening quantity.
const PART_ZH = String.raw`(?:\s*(?!(?:把|将|给|分成|分给|分为|分组|放进|放入))\p{Script=Han}、?){0,12}?\s*(?:部分|份|堆|组(?![成织合队]))`;
const PART_EN = String.raw`(?:\s+(?!(?:in|into|of|for|from|to|with|then|is|are|has|have)\b)[a-z]+(?:[-‐‑–][a-z]+)*,?){0,5}?\s+(?:part|share|pile|group)`;
// Number agreement distinguishes "two shares" from the verb in "two children share".
const PART_COUNT = new RegExp(String.raw`(?<!\d|\d\.)(?:\d+${PART_ZH}|1${PART_EN}\b|(?!1(?!\d))\d+${PART_EN}s\b)`, 'giu');
const shownNumbers = (question: string) => numericText(question).replace(PART_COUNT, ' ');

const ZH_PREDICATE = /(?:是|为|有|得|等于|剩下?|余下?|得到)\s*/;
const EN_COPULA = /(?:is|are|was|were)(?:\s+(?:it|there|this|that|they|the\s+(?:answer|result)))?/;
const EN_RESULT = /(?:be|equals?|has|have|had|gets?|got|makes?|made|leaves?|left|remains?|yields?|totals?|comes?\s+to|(?:it|that|there|here|what|who)['’]s)/;
const EN_PREDICATE = String.raw`\b(?:${EN_COPULA.source}|${EN_RESULT.source})\s+(?:(?:only|just|exactly|now|still|always|also|a\s+total\s+of)\s+)*`;
const EN_LEFT = /(?:\s+[a-z]+){0,4}?\s+(?:(?:is|are|was|were)\s+(?:(?:still|now)\s+)?left\b(?!-)|remains?\b)/i;
// An interrogative can supply the subject or ask what to do with an operand.
// A predicate or a subordinate clause before the match means the number is being stated.
const EN_ASK = /\b(?:how\s+many|what|which)\s+(?:(?!(?:if|when|after|because|while|since|though|and|or|then|but|that|is|are|was|were|has|have|gets?|left|remains?|equals?)\b)[a-z'-]+\s+){0,6}$/i;
const ZH_ASK = /(?:几|多少|哪|什么)[\p{Script=Han}\s]{0,8}$/u;
const CLAUSE_BREAK = /[。!?！？,，;；\n]|(?<!\d)\.|\.(?!\d)/;

const statesNumber = (text: string, a: string): boolean => {
  const quantity = String.raw`(?:${a}(?!\d|\.\d)|(?<!●)●{${a}}(?!●))`;
  const written = new RegExp(String.raw`(?:=\s*${quantity}|^\s*${quantity}\s*$)`, 'i');
  const zh = new RegExp(ZH_PREDICATE.source + quantity, 'g');
  const en = new RegExp(EN_PREDICATE + quantity, 'gi');
  const leftover = new RegExp(String.raw`(?<!\d|\d\.)${quantity}${EN_LEFT.source}`, 'gi');
  const matches = (clause: string, pattern: RegExp, asks: RegExp) =>
    [...clause.matchAll(pattern)].some((match) => !asks.test(clause.slice(0, match.index)));
  return text.split(CLAUSE_BREAK).some((clause) =>
    written.test(clause)
    || matches(clause, zh, ZH_ASK)
    || matches(clause, en, EN_ASK)
    || matches(clause, leftover, EN_ASK));
};

// Match a direct leftover question. In English accept a short noun phrase, with no relative clause.
const LEFT_ZH = /剩(?:下)?\s*(?:几|多少)/;
const LEFT_EN = /\bhow\s+many(?:\s+(?!(?:that|which|who)\b)[a-z]+){0,3}\s+are\s+left\b(?!-)/i;
const asksLeft = (q: string) => LEFT_ZH.test(q) || LEFT_EN.test(q);
const MENTIONS_PARTS = /部分|份|堆|组|\b(?:parts?|shares?|piles?|groups?)\b/i;
const COUNTS_STEPS = /步|次|\b(?:steps?|times?(?!\s+tables?)|repetitions?|how\s+often)\b/i;
const NAMES_RESULT = /答案|得数|结果|\b(?:answer|result)\b/i;
const OPERATION_CHOICE = /加法?还是(?:用)?减|减法?还是(?:用)?加|\b(?:add\s+or\s+subtract|subtract\s+or\s+add|addition\s+or\s+subtraction|subtraction\s+or\s+addition)\b/i;
const PARTS_IN_GUIDANCE = /[一两]个?部分|\btwo\s+parts\b/gi;
const TWO_STEPS = /(?<=[算分])两步/g;
// Both translations must support the parts exception when both are given.
const partsGuide = (text: string, asked: readonly string[]) =>
  OPERATION_CHOICE.test(text) && !NAMES_RESULT.test(text) && asked.every((q) => asksLeft(q) && !MENTIONS_PARTS.test(q));

const plainWords = (text: string, parts: boolean, steps: boolean) => {
  const half = text.replace(/一半/g, '半').replace(/哪一步/g, '哪步');
  const whole = parts ? half.replace(PARTS_IN_GUIDANCE, ' ') : half;
  return steps ? whole.replace(TWO_STEPS, '几步') : whole;
};

const leaksNumber = (text: string, a: string, asked: readonly string[]) => {
  const parts = partsGuide(text, asked);
  const countsSteps = asked.some((q) => COUNTS_STEPS.test(q));
  const steps = !countsSteps && Boolean(asked[0]) && /先算/.test(text);
  // "It is a part" identifies a component of a subtraction story.
  const statements = numericText(parts ? text.replace(/(?<=是)一部分/g, '其中的部分') : text, true);
  if (SAYS(a).test(statements) || statesNumber(statements, a)) return true;
  if (a === '2' && countsSteps && text.search(TWO_STEPS) >= 0) return true;
  return asked.every((q) => mentions(statements, a) > mentions(shownNumbers(q), a))
    && mentions(numericText(plainWords(text, parts, steps), true), a) > 0;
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
