import { answerForms } from './child-options';
import { leaksFinalAnswer, mentionsWorksheetKey } from './answer-leak';
import type { TeachItem, TeachStep } from './types';

const askedBoth = /有没有|是不是|能不能|够不够|对不对|要不要|[有是]\s*(?:几|多少|什么)|是\s*哪/g;
const lookZh = /^\s*看(?:看)?(?:题里的)?\s*([a-z]+(?:\s+[a-z]+)?)\s*(?:和\s*([a-z]+(?:\s+[a-z]+)?)\s*)?这(?:两)?个词\s*[。．.！!？?]*\s*$/i;
const lookEn = /^\s*look at (?:the )?words?\s+['"“‘]?([a-z]+(?:\s+[a-z]+)?)['"”’]?(?:\s+in the question)?\s*[。．.！!？?]*\s*$/i;

const pointedWords = (text: string): string[] => {
  const line = text.normalize('NFKC');
  const zh = line.match(lookZh);
  if (zh) return [zh[1]!, zh[2]].filter((word): word is string => Boolean(word)).map((word) => word.toLowerCase());
  const en = line.match(lookEn);
  return en ? [en[1]!.toLowerCase()] : [];
};

const lookClue = (text: string, item: TeachItem): boolean | null => {
  const words = pointedWords(text);
  if (!words.length) return null;
  const printed = item.question.toLowerCase();
  if (!words.every((word) => printed.includes(word))) return null;
  const blocked = [...(item.options ?? []), item.correctAnswer, ...(item.acceptedAnswers ?? [])].map((word) => word.toLowerCase());
  return words.some((word) => blocked.includes(word));
};

const leaksKey = (text: string, step: TeachStep, item: TeachItem, correctAnswer: string): boolean => {
  const { check: _, ...sheet } = item;
  const worksheet = step.check.kind === 'calc' ? { ...sheet, check: { kind: 'arith' as const, expr: step.check.expr } } : sheet;
  const checkItem = { ...worksheet, correctAnswer, acceptedAnswers: [] };
  return leaksFinalAnswer(text, checkItem) || (step.check.kind === 'calc' && mentionsWorksheetKey(text, checkItem));
};

export const givesStepAnswer = (text: string, step: TeachStep, item: TeachItem): boolean => {
  const pointed = lookClue(text, item);
  if (pointed !== null) return pointed;
  const line = text.replace(askedBoth, '');
  const keys = step.check.kind === 'calc' ? [String(step.check.expected)] : step.check.accepted.flatMap(answerForms);
  return keys.some((correctAnswer) => leaksKey(line, step, item, correctAnswer));
};
