import { acknowledgement, bareReply, childText, pureAck, yesNoQuestion } from './child-language';
import { calcAnswer, comparisonReply, comparisonWord, correctSplit, earlyMathAnswer } from './child-math';
import { contextualAnswer } from './context-answer';
import { completeEquation, isInverseAddition } from './math-expression';
import { questionComparison } from './math-claims';
import { questionExpression } from './question-math';
import { CLASSIFIER, NUMBER_TOKEN, numberReply, numberWord } from './numbers';
import type { TeachItem, TeachStep } from './types';

const synonyms = [
  ['不够', '不够减', '不太够', '不能减', '减不了', 'not enough'], ['够', '够减', 'enough'],
  ['减', '减法', 'minus', 'subtract', 'subtraction'], ['加', '加法', 'plus', 'add', 'addition'],
  ['变少了', '变少', '少了', '少', '更少', 'less', 'fewer', '鸟变少了'],
  ['变多了', '变多', '多了', '更多', 'more', '鸟变多了'],
  ['左右结构', '左右', '左右的'], ['上下结构', '上下', '上下的'],
  ['小', '小的', '小一点', '比较小', '更小'], ['大', '大的', '比较大', '更大'],
  ['是', '是的', '是啊', '对', '对的', '对啊', 'yes'], ['不是', '不对', 'no'],
  ['第一声', '一声', '第1声', '第一'], ['第二声', '二声', '第2声', '第二'],
  ['第三声', '三声', '第3声', '第三'], ['第四声', '四声', '第4声', '第四'],
];

export const answerForms = (text: string): readonly string[] => {
  const bare = bareReply(childText(text));
  return synonyms.find((group) => group.includes(bare)) ?? [bare];
};

export const answerToken = (text: string): string => {
  return answerForms(text)[0] ?? '';
};

export const sameTeachAnswer = (a: string, b: string): boolean => {
  const first = answerToken(a), second = answerToken(b);
  if (!first || !second) return false;
  if (first === second) return true;
  const num = numberReply(first);
  if (num !== null && num === numberReply(second)) return true;
  const sign = comparisonWord(first);
  return sign !== null && sign === comparisonWord(second);
};

const optUnit = `(?:\\s*${CLASSIFIER})?`;
const enough = new RegExp(`^(${NUMBER_TOKEN})${optUnit}\\s*(不?够)(?:减)?\\s*(${NUMBER_TOKEN})?${optUnit}$`);
const enoughQuestion = new RegExp(`(${NUMBER_TOKEN})\\s*够(?:不够)?减\\s*(${NUMBER_TOKEN})`);
const sizes = new RegExp(`^(${NUMBER_TOKEN})(?:\\s*比\\s*(${NUMBER_TOKEN}))?\\s*(?:更)?([大小多少])$`);
const sizeQuestion = new RegExp(`(${NUMBER_TOKEN})\\s*比\\s*(${NUMBER_TOKEN})`);

const capacityResult = new RegExp(`^(${NUMBER_TOKEN})${optUnit}\\s*减(?:去)?\\s*(${NUMBER_TOKEN})${optUnit}\\s*(不?够)$`);
const capacityReason = new RegExp(`^(不?够)[,，]\\s*(${NUMBER_TOKEN})\\s*比\\s*(${NUMBER_TOKEN})\\s*([大小])$`);

const enoughWithReason = (text: string, question: string): string | undefined => {
  const asked = question.match(enoughQuestion);
  if (!asked) return undefined;
  const [a, b] = asked.slice(1).map(numberWord);
  if (a === null || b === null) return undefined;
  const statement = text.match(capacityResult);
  if (statement && numberWord(statement[1]!) === a && numberWord(statement[2]!) === b) return statement[3];
  const reason = text.match(capacityReason);
  if (!reason) return undefined;
  const [first, second] = [numberWord(reason[2]!), numberWord(reason[3]!)];
  const pairMatches = (first === a && second === b) || (first === b && second === a);
  if (!pairMatches) return undefined;
  const value = questionComparison(question);
  const truth = reason[4] === '小' ? first! < second! : first! > second!;
  return value === reason[1] && truth ? value ?? undefined : undefined;
};

const contextualChoice = (text: string, question: string): string => {
  const eq = text.match(enough), askedEnough = question.match(enoughQuestion);
  if (eq && askedEnough && numberWord(eq[1]!) === numberWord(askedEnough[1]!) &&
      (!eq[3] || numberWord(eq[3]) === numberWord(askedEnough[2]!))) return eq[2]!;
  if (askedEnough && /^不?够减/.test(text) && numberWord(text.replace(/^不?够减\s*/, '')) === numberWord(askedEnough[2]!)) {
    return text.startsWith('不') ? '不够' : '够';
  }
  const cmp = text.match(sizes), askedSize = question.match(sizeQuestion);
  if (!cmp || !askedSize) return text;
  const [a, b] = askedSize.slice(1).map(numberWord);
  const first = numberWord(cmp[1]!), second = cmp[2] ? numberWord(cmp[2]) : null;
  if (a === null || b === null || first === null) return text;
  if (first === a && (second === null || second === b)) return cmp[3]!;
  if (first === b && second === a) return ({ 大: '小', 小: '大', 多: '少', 少: '多' } as Record<string, string>)[cmp[3]!] ?? text;
  return text;
};

const matchesLeadQuantity = (text: string, leadNumber: string | undefined, held: string): boolean => {
  if (!leadNumber) return false;
  const leadVal = numberWord(leadNumber);
  if (leadVal === null) return false;
  const m = text.match(new RegExp(`^(${NUMBER_TOKEN})\\s+(.+)$`, 'i'));
  return Boolean(m && numberWord(m[1]!) === leadVal && childText(m[2]!) === held);
};

const completeWorksheetChoice = (text: string, worksheet: string, options: readonly string[]) => {
  const [left, right, extra] = childText(worksheet).split(/_{2,}|□/);
  if (right === undefined || extra !== undefined) return undefined;
  const before = left!.trim(), after = right.replace(/\s*\([^)]*\)\s*$/, '').trim();
  const leadNumber = before.match(new RegExp(`(${NUMBER_TOKEN})$`, 'i'))?.[1];
  return options.find((option) => {
    const held = childText(option);
    return matchesLeadQuantity(text, leadNumber, held) ||
      [`${before} ${held} ${after}`, `${before} ${held}`, ...(leadNumber ? [`${leadNumber} ${held}`] : [])]
        .some((form) => text === bareReply(childText(form)));
  });
};

const toneFromReply = (text: string, qZh: string): string | undefined => {
  if (!/第几声/.test(qZh) || !/^(?:第?\s*[一二三四1-4]\s*声|[一二三四1-4])$/.test(text)) return undefined;
  const digit = numberWord(text.replace(/[第声\s]/g, ''));
  return digit !== null ? `第${digit}声` : undefined;
};

const stripForQuestion = (text: string, step: TeachStep, item: TeachItem): readonly string[] => {
  const q = childText(step.question), qZh = childText(step.questionZh ?? step.question);
  const options = step.check.kind === 'accepted'
    ? [...new Set([...step.check.accepted, ...(step.check.wrong ?? []), ...(item.options ?? [])])] : [];
  const completion = item.kind === 'english' ? completeWorksheetChoice(text, item.question, options) : undefined;
  const subject = q.match(/^(?:is|does|has) ([a-z]+)\b/)?.[1];
  const contextualEn = subject && text.startsWith(`${subject} is `) ? text.slice(subject.length + 4) : undefined;
  const operation = /(?:加法|减法).*(?:还是|或者)/.test(qZh) && text.match(/^([加减]法)[.。,，\s]+\s*(\d+\s*[加减+-]\s*\d+)$/);
  const operationFits = operation && ((operation[1] === '减法') === /[减-]/.test(operation[2]!));
  const tone = toneFromReply(text, qZh);
  return [text, enoughWithReason(text, qZh) ?? contextualChoice(text, qZh), completion ?? '', contextualEn ?? '', operationFits ? operation[1]! : '', tone || ''].filter(Boolean);
};

const offeredOptions = (step: TeachStep, item: TeachItem) => {
  const question = childText(step.question);
  const options = item.options ?? [];
  return /还是|或者|\bor\b|\//.test(question) && options.every((o) => question.includes(childText(o))) ? options : [];
};

const numericAnswerMatches = (text: string, key: string, step: TeachStep, equation: ReturnType<typeof completeEquation>): boolean => {
  const expected = numberReply(key);
  if (expected === null) return false;
  if (!equation) return correctSplit(text, step, expected);
  if (!equation.isTrue) return false;
  const expression = questionExpression(step.questionZh ?? step.question);
  return equation.rhs === expected || Boolean(expression && isInverseAddition(equation, expression, expected));
};

type ChoiceCheck = Extract<TeachStep['check'], { kind: 'accepted' }>;

const earlyLanguageAnswer = (text: string, item: TeachItem) => {
  if (item.kind === 'math_zh' || item.kind === 'math_en') return null;
  const finals = [item.correctAnswer, ...(item.acceptedAnswers ?? [])];
  const completed = item.kind === 'english' ? completeWorksheetChoice(text, item.question, finals) : undefined;
  if (completed || finals.some((key) => sameTeachAnswer(text, key))) {
    return { kind: 'answer' as const, match: 'early_final' as const, value: completed ?? text };
  }
  return null;
};

const readListedReply = (text: string, step: TeachStep, item: TeachItem, check: ChoiceCheck) => {
  const { accepted, wrong: listedWrong } = check;
  const forms = stripForQuestion(text, step, item);
  const quantity = numberReply(text, item.question);
  const matches = (key: string) => (quantity !== null && quantity === numberReply(key) && (!key.endsWith('声') || text.endsWith('声'))) ||
    forms.some((form) => sameTeachAnswer(form, key));
  const keys = [...new Set([...accepted, ...(listedWrong ?? []), ...(item.options ?? [])].map(answerToken))];
  const contextual = contextualAnswer(text, `${step.question} ${step.questionZh ?? ''} ${item.question}`,
    keys.map((key) => ({ key, phrases: answerForms(key) })));
  const accepts = (key: string) => matches(key) || (contextual !== undefined && sameTeachAnswer(key, contextual));
  const hit = [...accepted].sort((a, b) => b.length - a.length).find(accepts);
  const wrong = [...(listedWrong ?? []), ...offeredOptions(step, item).filter((o) => !accepted.some((a) => sameTeachAnswer(a, o)))].find(matches);
  if (hit && wrong) return null;
  if (hit) return { kind: 'answer' as const, match: 'step' as const, value: hit };
  if (!wrong && acknowledgement.test(text)) return null;
  return earlyMathAnswer(text, item) ?? earlyLanguageAnswer(text, item) ??
    (wrong ? { kind: 'answer' as const, match: 'wrong' as const, value: wrong } : null);
};

export const listedOptionReply = (text: string, step: TeachStep, item: TeachItem) => {
  const bare = bareReply(text);
  const choices = step.check.kind === 'accepted' ? [...step.check.accepted, ...step.check.wrong ?? []] : [];
  const keys = [...choices, ...item.options ?? [], item.correctAnswer, ...item.acceptedAnswers ?? []];
  const alias = bare === '停' && keys.some((key) => childText(key) === 'stop') ? 'stop' : bare;
  if (!keys.some((key) => bareReply(childText(key)) === alias || sameTeachAnswer(alias, key))) return null;
  const parsed = step.check.kind === 'calc' ? calcAnswer(alias, step, item) : acceptedAnswer(alias, step, item);
  const option = item.options?.find((key) => bareReply(childText(key)) === alias);
  return parsed ?? (option ? { kind: 'answer' as const, match: 'wrong' as const, value: option } : null);
};

export const acceptedAnswer = (text: string, step: TeachStep, item: TeachItem) => {
  if (step.check.kind !== 'accepted') return null;
  if (pureAck.test(text) && !yesNoQuestion.test(step.question)) return null;
  const { accepted, wrong } = step.check;
  const equation = completeEquation(text);
  if (equation && !equation.isTrue) return null;
  const exact = [...accepted].sort((a, b) => b.length - a.length)
    .find((key) => bareReply(childText(key)) === text);
  if (exact && !wrong?.some((key) => sameTeachAnswer(key, exact))) return { kind: 'answer' as const, match: 'step' as const, value: exact };
  const compared = comparisonReply(text, step, item);
  if (compared) return compared;
  const numericHit = accepted.find((a) => numericAnswerMatches(text, a, step, equation));
  if (numericHit) return { kind: 'answer' as const, match: 'step' as const, value: numericHit };
  if (equation) return earlyMathAnswer(text, item);
  return readListedReply(text, step, item, step.check);
};
