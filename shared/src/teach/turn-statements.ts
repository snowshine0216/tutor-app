import { numberAllowed, type NumberRule } from '../grades';
import { leaksFinalAnswer, mentionsWorksheetKey } from './answer-leak';
import { stepHint } from './lines';
import { normalizeMath } from './math-expression';
import { splitSentences } from './speech-shape';
import type { TalkLanguage, TeachItem, TeachStep } from './types';

export const statementRoom = (question: string, language: TalkLanguage, cap = language === 'en' ? 60 : 45): number =>
  Math.min(cap, 90 - question.length - (language === 'en' ? 1 : 0));

export const oneStatement = (text: string): boolean =>
  !/[?？\r\n\u2028\u2029]/.test(text) && !/吗[。.!！]?$|^(?:why|how|what|when|which|can you|could you|is (?:it|this|that))\b/i.test(text) &&
  splitSentences(text).length === 1;

export const beforeQuestion = (statement: string, question: string, lang: TalkLanguage): string => {
  const end = /[。.!！]$/.test(statement) ? '' : lang === 'en' ? '.' : '。';
  return statement + end + (lang === 'en' ? ' ' : '') + question;
};

const kindClue = (item: TeachItem, lang: TalkLanguage): string => {
  if (lang === 'en') return 'Look for the clue word.';
  if (item.kind === 'english') return '看看提示词。';
  if (item.kind === 'chinese') return '慢慢读一读。';
  return '用手指或圆点数一数。';
};

export const clueTurn = (item: TeachItem, step: TeachStep, question: string, lang: TalkLanguage): string => {
  const clue = (lang === 'zh' && item.kind === 'english' ? step.clueZh : step.clue) || kindClue(item, lang);
  const line = beforeQuestion(clue, question, lang);
  if (line.length <= 90) return line;
  const fallback = beforeQuestion(kindClue(item, lang), question, lang);
  return fallback.length <= 90 ? fallback : question;
};

export const wrongTurn = (item: TeachItem, step: TeachStep, value: number | null, lang: TalkLanguage, rule: NumberRule): string => {
  const hint = stepHint(step, lang);
  const fallback = clueTurn(item, step, hint, lang);
  const operands = step.check.kind === 'calc' && normalizeMath(step.check.expr).match(/^(\d+)\s*-\s*(\d+)$/);
  if (!operands || value === null) return fallback;
  const [, total, removed] = operands.map(Number);
  const sum = removed! + value;
  if (sum === total || ![total!, removed!, value, sum].every((n) => Number.isSafeInteger(n) && numberAllowed(n, rule))) return fallback;
  const statement = lang === 'en' ? `${removed} and ${value} make ${sum}, not ${total}.` : `${removed} 加 ${value} 是 ${sum}，不是 ${total}。`;
  const line = beforeQuestion(statement, hint, lang);
  return line.length > 90 || mentionsWorksheetKey(statement, item) || leaksFinalAnswer(statement, item) ? fallback : line;
};

const redirects = {
  en: ['Sounds fun.', 'We can chat later.', 'Thanks for sharing.'],
  zh: ['听起来挺有趣。', '我们待会儿聊。', '谢谢你告诉我。'],
} as const;

export const offTopicTurn = (turn: number, last: number | undefined, question: string, lang: TalkLanguage) => {
  const choice = turn % redirects[lang].length;
  const index = choice === last ? (choice + 1) % redirects[lang].length : choice;
  return { index, text: beforeQuestion(redirects[lang][index]!, question, lang) };
};
