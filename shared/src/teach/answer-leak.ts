import { evalExpr, truthOf } from '../verify';
import { answerToken } from './child-options';
import { comparisonWord } from './child-math';
import { comparisonAnnounced, spokenEquations } from './math-claims';
import { EXPRESSION, normalizeMath } from './math-expression';
import { NUMBER_TOKEN, numberReply, numberWord } from './numbers';
import type { TeachItem } from './types';

const prepare = (text: string) => text.normalize('NFKC').toLowerCase().trim();
const escape = (s: string) => s.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&');
const phrase = (s: string): string => {
  const source = escape(prepare(s).replace(/[。.!?！？]+$/, '')).replace(/\s+/g, '\\s+');
  return `${/^[a-z]/.test(s.toLowerCase()) ? '\\b' : ''}${source}${/[a-z]$/i.test(s) ? '\\b' : ''}`;
};

const answerLead = String.raw`(?:答案(?:其实|就|应该|正好)?(?:是|为)?|(?:得数|结果)(?:就是|是|为)|应(?:该)?(?:该)?[选填写]|(?:选|填|写)(?:上|入|成|一?个|的是)?|【?正确答案】?|\b(?:the\s+)?(?:correct\s+)?answer\s*(?:is|would be)?|\b(?:choose|pick|write|fill in|select|use)\b)`;
const quoteGap = String.raw`[\s:：,，"'“”‘’「」]*`;
const offers = /还是|或者|或是|\bor\b|\//i;
const explicit = (text: string, target: string) => new RegExp(`${answerLead}${quoteGap}${target}`, 'i').test(text);
const matches = (text: string, target: string) => new RegExp(target, 'i').test(text);

const neutralChoice = (text: string, target: string, item: TeachItem): boolean =>
  offers.test(text) && (item.options ?? []).some((o) => phrase(o) !== target && matches(text, phrase(o)));

const writtenSentence = (text: string, item: TeachItem, key: string): boolean => {
  const [before, after, extra] = prepare(item.question).split(/_{2,}|□/);
  if (after === undefined || extra !== undefined || item.kind !== 'english') return false;
  const end = after.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return matches(text, phrase(`${before!.trim()} ${key} ${end}`.trim()));
};

const functionWord = /^(?:am|is|are|was|were|a|an|the|to|do|does|has|have|this|that|these|those|in|on|it|of|and|at|he|she|i|we|you|they)$/i;

const wordLeaked = (text: string, key: string, item: TeachItem): boolean => {
  const target = phrase(key);
  if (!target || !matches(text, target)) return false;
  const announce = text.split(/[。.!?！？]/).some((clause) => explicit(clause, target) && !neutralChoice(clause, target, item));
  if (announce || writtenSentence(text, item, key)) return true;
  const clauses = text.split(/[。.!?！？]/).filter((clause) => !neutralChoice(clause, target, item));
  return clauses.some((clause) => {
    if (!matches(clause, target)) return false;
    if (matches(clause, `^${quoteGap}${target}${quoteGap}$`)) return true;
    if (functionWord.test(key)) return false;
    if (item.options?.some((o) => answerToken(o) === answerToken(key))) return true;
    return matches(clause, target) && !matches(prepare(item.question), target);
  });
};

const countNumber = (text: string, target: number) => {
  const numbers = [...text.matchAll(new RegExp(NUMBER_TOKEN, 'gi'))].filter((m) => {
    const after = text.slice((m.index ?? 0) + m[0].length);
    const before = text.slice(0, m.index);
    return !/^[起样边共些般定直下看想试遍比数步次半]/.test(after) && !/第\s*$/.test(before) && numberWord(m[0]) === target;
  });
  return numbers.length + (text.match(/●+/g) ?? []).filter((dots) => dots.length === target).length;
};

const expressesAnswer = (text: string, n: number): boolean => {
  const leads = String.raw`(?:还?剩(?:下)?|一共(?:有|是)?|就是|(?<!等于)得(?:到)?|等于|\bit is\b|\bthere (?:are|is)\b)`;
  const tokens = new RegExp(`(?:${answerLead}|${leads})${quoteGap}(${NUMBER_TOKEN})`, 'gi');
  return [...text.matchAll(tokens)].some((m) => numberWord(m[1]!) === n);
};

const mathExpressions = (text: string): readonly string[] =>
  (normalizeMath(text).match(new RegExp(EXPRESSION, 'g')) ?? [])
    .map((expr) => expr.replace(/\s+/g, '')).filter((expr) => /\d[+*/-]|\)[+*/-]/.test(expr));

const referencedResult = /(?:答案|得数|结果)\s*(?:就是|是)?[^，,。.!?！？]{0,8}(?:多|少)\s*\d|比\s*(?:正确)?(?:答案|得数|结果)\s*(?:[大小多少])|(?:合起来|加起来|减去|相差)\s*(?:就是|是|等于)\s*(?:正确)?(?:答案|得数|结果)/;

const numericLeak = (text: string, n: number, item: TeachItem): boolean => {
  if (numberReply(text.split(/[，,。!?]/, 1)[0] ?? '') === n || expressesAnswer(text, n) || countNumber(text, n) > countNumber(prepare(item.question), n)) return true;
  if (spokenEquations(text).some((eq) => eq.isTrue && eq.rhs === n)) return true;
  if (referencedResult.test(text)) return true;
  const given = mathExpressions(item.question);
  return mathExpressions(text).some((expr) => !given.includes(expr) && evalExpr(expr) === n);
};

const signWords = { '>': String.raw`(?:>|大于(?:号)?|\bgreater than(?: sign)?\b)`, '<': String.raw`(?:<|小于(?:号)?|\bless than(?: sign)?\b)`,
  '=': String.raw`(?:=|等于(?:号)?|等号|\bequal(?:s| to)?(?: sign)?\b)` };

const comparisonLeak = (text: string, sign: keyof typeof signWords, item: TeachItem): boolean => {
  const key = signWords[sign];
  const another = Object.entries(signWords).some(([other, pattern]) => other !== sign && matches(text, pattern));
  if (explicit(text, key) && !(offers.test(text) && another)) return true;
  if (matches(text, `^${quoteGap}${key}${quoteGap}$`)) return true;
  if (item.check?.kind !== 'compare') return false;
  const left = evalExpr(item.check.left), right = evalExpr(item.check.right);
  return left !== null && right !== null && comparisonAnnounced(text, sign, left, right);
};

export const leaksFinalAnswer = (text: string, item: TeachItem): boolean => {
  const line = prepare(text);
  const truth = truthOf(item.check);
  const math = item.kind === 'math_en' || item.kind === 'math_zh';
  const number = typeof truth === 'number' ? truth : math ? numberReply(item.correctAnswer) : null;
  if (number !== null) return numericLeak(line, number, item);
  const sign = typeof truth === 'string' ? truth : math ? comparisonWord(item.correctAnswer) : null;
  if (sign) return comparisonLeak(line, sign, item);
  return [item.correctAnswer, ...(item.acceptedAnswers ?? [])].filter((key) => key.trim()).some((key) => wordLeaked(line, key, item));
};
