// Pure: does a hint give the answer away? A hint is shown after one wrong try, so it points to the next step and never
// holds the answer (CLAUDE.md: guide step by step, never the answer at once). T53a found 25 of 36 practice hints did.
// A hint gives the answer when it names it more often than the question does: in "□ + 2 = 4" (answer 2) the hint
// "去掉 2 个" repeats an operand (T53c live run). A run of ● dots in the question is its number ("●●" is 2).
// Numeric Chinese notation is checked, while other Chinese words remain outside this deterministic guard.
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
const nfkc = (s: string) => s.normalize('NFKC');
// Keep idioms such as 一共/比一比 and words such as 两边 intact. They do not name a numeric quantity.
// “一对一对” describes pairing and “一份是几” asks about a share. Neither states its size.
const quantities = (s: string) => s.replace(/(?:用●)?一对一对/g, '成对').replace(/一份(?=是几|有几|是多少)/g, '每份');
const TWO_PARTS = /\btwo\s+parts\b/gi;
const numericText = (s: string) => quantities(s).replace(TWO_PARTS, '2 parts').replace(/[零〇一二两三四五六七八九十百]+/g, (word, at: number, text: string) => {
  const after = text.slice(at + word.length);
  if (word.length === 1 && /^[起样边共些般定直下看想试遍比数]/.test(after)) return word;
  return String(chineseToNum(word));
});

// Match a direct leftover question. In English accept a short noun phrase, with no relative clause.
const LEFT_ZH = /剩(?:下)?\s*(?:几|多少)/;
const LEFT_EN = /\bhow\s+many(?:\s+(?!(?:that|which|who)\b)[a-z]+){0,3}\s+are\s+left\b(?!-)/i;
const asksLeft = (q: string) => LEFT_ZH.test(q) || LEFT_EN.test(q);
const MENTIONS_PARTS = /部分|\bparts?\b/i;
const COUNTS_STEPS = /步|(?:几|多少)次|\b(?:steps?|how\s+many\s+times)\b/i;
// T156: a lost hint costs less than a leak. Both translations must support the parts exception when both are given.
const plainWords = (text: string, asked: string) => {
  const parts = /加法?还是减|\badd\s+or\s+subtract\b/i.test(text) && asked.split('\n').every(asksLeft) && !MENTIONS_PARTS.test(asked);
  const steps = /先算/.test(text) && asked && !COUNTS_STEPS.test(asked);
  const half = text.replace(/一半/g, '半').replace(/哪一步/g, '哪步');
  const whole = parts ? half.replace(/[一两]个?部分/g, '部分').replace(TWO_PARTS, 'parts') : half;
  return steps ? whole.replace(/(?<=[算分])两步/g, '几步') : whole;
};

// Even then only when the hint names the answer nowhere else.
const onlyPoints = (text: string, a: string, asked: string) => mentions(numericText(plainWords(text, asked)), a) === 0;

/** `asked`: the question in every language it has, when `rawQuestion` is one of them. */
export const givesAnswer = (rawText: string, rawAnswer: string, rawQuestion = '', asked = rawQuestion): boolean => {
  const [text, a, question] = [nfkc(rawText), nfkc(rawAnswer).trim(), nfkc(rawQuestion)];
  if (!a || !text) return false;
  if (/^\d+$/.test(a)) {
    const shown = question.replace(TWO_PARTS, 'parts').replace(/两个?部分/g, '部分');
    return numberGiven(numericText(text), a, numericText(shown)) && !onlyPoints(text, a, asked);
  }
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
const given = (hint: string, it: Hinted) => {
  const qs = [it.q_zh, it.q_en].filter((q): q is string => !!q);
  return (qs.length ? qs : ['']).every((q) => givesAnswer(hint, it.answer, q, qs.join('\n')));
};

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
