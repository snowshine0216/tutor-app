import { evalExpr, truthOf } from '../verify';
import { answerForms, answerToken } from './child-options';
import { comparisonWord } from './child-math';
import { asNumbers, comparisonAnnounced, spokenEquations } from './math-claims';
import { isInverseAddition, EXPRESSION, normalizeMath } from './math-expression';
import { NUMBER_TOKEN, numberReply, numberWord } from './numbers';
import { normalizeNumberNames, numberOccurrences, spokenNumbers } from './spoken-numbers';
import { choiceLeak } from './choice-leak';
import type { TeachItem } from './types';

const prepare = (text: string) => text.normalize('NFKC').toLowerCase().trim();
const escape = (s: string) => s.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&');
export const phrase = (s: string): string => {
  const source = escape(prepare(s).replace(/[。.!?！？]+$/, '')).replace(/\s+/g, '\\s+');
  return `${/^[a-z]/.test(s.toLowerCase()) ? '\\b' : ''}${source}${/[a-z]$/i.test(s) ? '\\b' : ''}`;
};

const answerLead = String.raw`(?:答案(?:其实|就|应该|正好)?(?:是|为)?|(?:得数|结果)(?:就是|是|为)|应(?:该)?(?:该)?[选填写]|(?:选|填|写)(?:上|入|成|一?个|的是)?|【?正确答案】?|\b(?:the\s+)?(?:correct\s+)?answer\s*(?:is|would be)?|\b(?:choose|pick|write|fill in|select|use)\b)`;
const quoteGap = String.raw`[\s:：,，"'“”‘’「」]*`;
const offers = /还是|或者|或是|\bor\b|\//i;
const explicit = (text: string, target: string) => new RegExp(`${answerLead}${quoteGap}${target}`, 'i').test(text);
const matches = (text: string, target: string) => new RegExp(target, 'i').test(text);

const writtenSentence = (text: string, item: TeachItem, key: string): boolean => {
  const [before, after, extra] = prepare(item.question).split(/_{2,}|□/);
  if (after === undefined || extra !== undefined || item.kind !== 'english') return false;
  const suffix = after.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const end = suffix.split(/\s+/).slice(0, 3).join(' ');
  return matches(text, phrase([before!.trim(), key, end].filter(Boolean).join(' ')));
};

const functionWord = /^(?:am|is|are|was|were|a|an|the|to|do|does|has|have|this|that|these|those|in|on|it|of|and|at|he|she|i|we|you|they)$/i;
const quoted = /["“‘「]([^"”’」]+)["”’」]/g;

export const optionMentioned = (text: string, key: string, item: TeachItem): boolean => {
  const target = phrase(key);
  const spelled = /^[a-z]{2,}$/i.test(key) && matches(text, `\(?<![a-z][-·])\\b${[...key].join('[-·]')}\\b(?![-·][a-z])`);
  if (spelled) return true;
  if (!matches(text, target)) return false;
  if (!functionWord.test(key)) return answerForms(key).some((word) => matches(text, phrase(word)));
  if (explicit(text, target) || writtenSentence(text, item, key)) return true;
  if ([...text.matchAll(quoted)].some((q) => matches(q[1]!, target))) return true;
  if (matches(text, `\\b(?!or\\b|not\\b)[a-z]+\\s+${target}\\s*[?？]?$`) && /^(?:how|what|which)\b/i.test(text.trim())
    && !(item.options ?? []).some((option) => option !== key && matches(text, phrase(option)))) return false;
  return matches(text, `(?:^|\\b(?:not|or|with)\\s+|(?:还是|或者)\\s*)${target}(?=[\\s,，.!?。！？:：]|$)`) &&
    !matches(text, `^${target}\\s+[a-z]+`) || matches(text, `${target}${quoteGap}(?=$|[,.!?。！？])`);
};

const structureAlternatives: Readonly<Record<string, string>> = {
  左右结构: '并排|左右', 上下结构: '上下|叠起来',
};

const pairedOptions = (line: string, item: TeachItem): number => {
  const choices = item.options ?? [];
  const offered = line.replace(/(?:the )?(?:correct )?answer is\b/gi, 'answer:');
  return choices.filter((key) => {
    if (answerForms(key).some((word) => optionMentioned(offered, word, item))) return true;
    if (!offers.test(offered)) return false;
    const structure = structureAlternatives[key];
    return Boolean(structure && matches(offered, structure)) || matches(offered, `${phrase(key)}\\s*(?:or\\b|还是|或者|/)`);
  }).length;
};

const partsInOrder = (text: string, key: string): boolean => {
  const parts = key.match(/\p{Script=Han}|[\p{Letter}\p{Number}]+/gu) ?? [];
  if (parts.length < 2) return false;
  if (matches(text, parts.map(phrase).join(String.raw`[\s,，、"'“”‘’「」]*`))) return true;
  const cited = [...text.matchAll(quoted)].map((m) => m[1]).join('');
  if (cited.includes(parts.join(''))) return true;
  return parts.length >= 3 && parts.every((part) => /^\p{Script=Han}$/u.test(part)) &&
    matches(text, parts.map(phrase).join(String.raw`[^。.!?！？]{0,8}`));
};

const wordLeaked = (text: string, key: string, item: TeachItem): boolean => {
  const target = phrase(key);
  if (!target) return false;
  if (item.options?.length && pairedOptions(text, item) >= 2) {
    const selectsKey = text.split(/[。.!?！？]/).some((clause) =>
      !offers.test(clause) && (explicit(clause, target) || /不是/.test(clause) && matches(clause, `(?<!不)是${quoteGap}${target}`)));
    return selectsKey || writtenSentence(text, item, key);
  }
  if (partsInOrder(text, key) || writtenSentence(text, item, key)) return true;
  if (item.options?.some((option) => sameOption(option, key))) return answerForms(key).some((word) => optionMentioned(text, word, item));
  return optionMentioned(text, key, item);
};

const sameOption = (option: string, key: string) => answerToken(option) === answerToken(key);

const indexedOption = /(?:选|填|写|用)\s*第[一二两三四五1-5]个|\b(?:the )?(?:first|second|third) (?:one|option|choice)\b/i;

export const hasSingleOption = (text: string, item: TeachItem): boolean =>
  Boolean(item.options?.length) && (pairedOptions(prepare(text), item) === 1 || indexedOption.test(text) && !offers.test(text));

// A given number may be pointed out as an operand, never as a proposed result.
const resultRole = /(?:答案|得数|结果|得|还?剩(?:下)?(?:的)?|一共|[合加]起来|也?是|有| leaves?| equals?| answer(?: is)?|=)[^\d\p{Script=Han}a-z]*(?:(?:正好|刚好|一共|还有|有|是|为)\s*)?$/iu;
const expressesAnswer = (text: string, n: number, item: TeachItem): boolean => numberOccurrences(text).some(({ value, before, after }) => {
  if (value !== n) return false;
  if (new RegExp(`${answerLead}${quoteGap}$`, 'i').test(before)) return true;
  if (!resultRole.test(before)) return false;
  // Pointing out what the worksheet gives is different from reporting an answer.
  if (/^(?:\s*(?:被|不够|够|是|比|飞走|拿走|减|加|(?:个|只)走了))/.test(after)) return false;
  const given = /(?:^|[。.!?,，;；])[^。.!?,，;；]*(?:原来|题目|开始|飞走了|拿走了|弯下|给了)[^。.!?,，;；]*$/i.test(before);
  return !given && !((item.question.includes(before.trim()) && before.trim().length > 3));
});

const mathExpressions = (text: string): readonly string[] =>
  (normalizeMath(text).match(new RegExp(EXPRESSION, 'g')) ?? [])
    .map((expr) => expr.replace(/\s+/g, '')).filter((expr) => /\d[+*/-]|\)[+*/-]/.test(expr));

const referencedResult = /(?:答案|得数|结果)\s*(?:就是|是)?[^，,。.!?！？]{0,8}(?:多|少)\s*\d|比\s*(?:正确)?(?:答案|得数|结果)\s*(?:[大小多少])|(?:合起来|加起来|减去|相差)\s*(?:就是|是|等于)\s*(?:正确)?(?:答案|得数|结果)/;

const roman = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];

const quantityDescription = (math: string, n: number): boolean => {
  const offset = math.match(/比\s*(\d+)\s*([多少])\s*(\d+)/);
  if (offset && Number(offset[1]) + (offset[2] === '多' ? 1 : -1) * Number(offset[3]) === n) return true;
  const between = math.match(/(?:答案|得数|结果)在\s*(\d+)\s*(?:和|与)\s*(\d+)\s*(?:的)?中间/);
  if (between && Math.abs(Number(between[1]) - Number(between[2])) === 2) return (Number(between[1]) + Number(between[2])) / 2 === n;
  const groups = math.match(/(\d+)\s*(?:是|等于)\s*(\d+)\s*个\s*(\d+)/);
  return Boolean(groups && Number(groups[3]) === n && Number(groups[1]) === Number(groups[2]) * n);
};

const asksForNumber = /(?:几|多少|\b(?:what|how many|how much)\b)[^?？]*[?？]/i;
const claimsAnswer = new RegExp(String.raw`${answerLead}|对吗|对不对|是不是|\bright\b`, 'i');
// An open question asks her to do the calculation. It gives nothing away unless it also states a result.
const statedPart = (text: string): string => text.split(/(?<=[。.!！?？])/)
  .filter((sentence) => !asksForNumber.test(sentence) || claimsAnswer.test(sentence)).join('');

const indirectQuantity = (text: string, n: number): boolean => {
  const ordinal = /(\d+)\s*的?\s*([前后])面?(?:的)?\s*(?:一|1)\s*个数/;
  const math = asNumbers(normalizeNumberNames(text));
  if (quantityDescription(math, n)) return true;
  const neighbor = math.match(ordinal);
  if (neighbor && Number(neighbor[1]) + (neighbor[2] === '后' ? 1 : -1) === n) return true;
  if (n === 5 && /(?:一|1)只手的手指(?:一样|那么|这么)多/.test(text)) return true;
  const spelled = roman[n - 1];
  return Boolean(spelled && (new RegExp(`^${spelled}\\s*(?:[，,。.!?]|对吗|right|$)`).test(text) || explicit(text, `\\b${spelled}\\b`)));
};

const openCalculation = new RegExp(String.raw`${EXPRESSION}\s*=\s*(?:几|多少|what|□)[个只块根颗支本条张]?[?？]`, 'gi');

const numericLeak = (text: string, n: number, item: TeachItem): boolean => {
  if (spokenNumbers(text).includes(n) && !spokenNumbers(item.question).includes(n)) return true;
  if (numberReply(text.split(/[，,。!?]/, 1)[0] ?? '') === n || expressesAnswer(text, n, item)) return true;
  const expr = item.check?.kind === 'arith' ? item.check.expr : undefined;
  if (spokenEquations(text).some((eq) => eq.isTrue && (eq.rhs === n || expr && isInverseAddition(eq, expr, n)))) return true;
  if (referencedResult.test(text) || indirectQuantity(text, n)) return true;
  const given = mathExpressions(`${item.question} ${expr ?? ''}`);
  return mathExpressions(normalizeMath(statedPart(text)).replace(openCalculation, '')).some((expr) => !given.includes(expr) && evalExpr(expr) === n);
};

const signWords = { '>': String.raw`(?:>|大于(?:号)?|\bgreater than(?: sign)?\b)`, '<': String.raw`(?:<|小于(?:号)?|\bless than(?: sign)?\b)`,
  '=': String.raw`(?:=|等于(?:号)?|等号|\bequal(?:s| to)?(?: sign)?\b)` };

const comparisonLeak = (text: string, sign: keyof typeof signWords, item: TeachItem): boolean => {
  const key = signWords[sign];
  const another = Object.entries(signWords).some(([other, pattern]) => other !== sign && matches(text, pattern));
  if (offers.test(text) && another) return false;
  if (explicit(text, key)) return true;
  const signName = sign === '=' ? /等号|equal(?:s)? sign/i : sign === '>' ? /大于号|greater than sign/i : /小于号|less than sign/i;
  if (signName.test(text) && !signName.test(item.question)) return true;
  if (matches(text, `^${quoteGap}${key}${quoteGap}$`)) return true;
  if (item.check?.kind !== 'compare') return false;
  const left = evalExpr(item.check.left), right = evalExpr(item.check.right);
  if (left === null || right === null) return false;
  const reversed = sign === '>' ? '<' : sign === '<' ? '>' : '=';
  if (comparisonAnnounced(text, sign, left, right) || comparisonAnnounced(text, reversed, right, left)) return true;
  const side = sign === '>' ? '左' : '右';
  return sign !== '=' && !offers.test(text) && new RegExp(`开口朝${side}|大[的数](?:在|是)${side}边|${Math.max(left, right)}\\s*(?:比较)?[大小多少][，,]`).test(text);
};

export const leaksFinalAnswer = (text: string, item: TeachItem, childText = ''): boolean => {
  const line = prepare(text);
  if (choiceLeak(line, item, childText)) return true;
  const truth = truthOf(item.check);
  const math = item.kind === 'math_en' || item.kind === 'math_zh';
  const number = typeof truth === 'number' ? truth : math ? numberReply(item.correctAnswer) : null;
  if (number !== null) return numericLeak(normalizeNumberNames(line), number, item);
  const sign = typeof truth === 'string' ? truth : math ? comparisonWord(item.correctAnswer) : null;
  if (sign) return comparisonLeak(line, sign, item);
  const key = item.correctAnswer;
  const tone = ['\u0304', '\u0301', '\u030c', '\u0300'].findIndex((mark) => key.normalize('NFD').includes(mark));
  const toneName = tone < 0 ? '' : `第[${'一二三四'[tone]}${tone + 1}]声`;
  if (item.kind === 'chinese' && toneName && matches(line, toneName) && pairedOptions(line, item) < 2 && !/还是|\bor\b/.test(line)) return true;
  return [key, ...(item.acceptedAnswers ?? [])].filter((key) => key.trim()).some((value) => wordLeaked(line, value, item));
};

export const mentionsWorksheetKey = (text: string, item: TeachItem): boolean => {
  const math = item.kind === 'math_zh' || item.kind === 'math_en';
  const number = math ? numberReply(item.correctAnswer) : null;
  if (number !== null) return spokenNumbers(text).includes(number);
  return [item.correctAnswer, ...(item.acceptedAnswers ?? [])].some((key) => key.trim() && matches(prepare(text), phrase(key)));
};

export const noteTitleGivesAnswer = (item: TeachItem): boolean =>
  Boolean(item.note && (mentionsWorksheetKey(item.note.topic, item) || leaksFinalAnswer(item.note.topic, item)));
