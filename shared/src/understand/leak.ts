import { leaksFinalAnswer, type TeachItem } from '../teach';
import { hasFalseEquation, spokenEquations } from '../teach/math-claims';
import { spokenNumbers } from '../teach/spoken-numbers';
import { scoldsChild } from '../teach/tone';
import {
  againLine, CHECK_LINE, hardQuestion, HOW_LINE, lookWordsQuestion, missingQuestion, ownWordsQuestion,
  PIECE_FALLBACK, REST_LINE, sentenceQuestion, STOP_LINE, WORD_LATER, WRITE_LINE,
} from './lines';
import type { UnderstandItem } from './types';

const teachItem = (item: UnderstandItem): TeachItem => ({
  id: item.id,
  kind: item.subject === 'english' ? 'english' : item.subject === 'chinese' ? 'chinese' : /[a-z]{2,}/i.test(item.sentence) ? 'math_en' : 'math_zh',
  question: item.sentence,
  studentAnswer: '',
  correctAnswer: item.answer,
  options: item.options,
});

const praise = /^对，/;
const verdict = /答对|答错|对了|错了|不对|正确|说得对|you(?:'re| are) right|\bwrong\b|\bcorrect\b/i;
const namedAnswer = /答案是|应该选|choose\s+is\b|the answer is/i;
const printed = (item: UnderstandItem) => [item.sentence, ...item.options].join(' ');
const fold = (text: string) => text.normalize('NFKC').replace(/[−–]/g, '-').replace(/\s+/g, '');
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const resultEq = (text: string) => /\d\s*[+\-−×÷*/]\s*\d\s*=\s*-?\d/.test(text) || spokenEquations(text).some((eq) => /=\s*-?\d/.test(eq.expr) || Number.isFinite(eq.rhs));

const printedCalc = (text: string, item: UnderstandItem) => {
  const hay = fold(printed(item));
  const found = fold(text).match(/\d[+\-×÷*/]\d/g) ?? [];
  return found.length > 0 && found.every((bit) => hay.includes(bit));
};

const calculation = (text: string, item: UnderstandItem) => {
  if (resultEq(text) || hasFalseEquation(text)) return true;
  if (printedCalc(text, item)) return false;
  return spokenEquations(text).length > 0 || /\d\s*[+\-−×÷*/=]\s*\d/.test(text);
};

const bounded = (value: string) => {
  const body = escape(value);
  if (/^\d+$/.test(value)) return `(?<!\\d)${body}(?!\\d)`;
  if (/^[a-z]+$/i.test(value)) return `\\b${body}\\b`;
  return body;
};

const hasChoice = (text: string, value: string) => new RegExp(bounded(value), 'i').test(text);

const listsChoices = (text: string, item: UnderstandItem) =>
  item.options.length > 1 && item.options.every((option) => hasChoice(text, option));

const namesOneChoice = (text: string, item: UnderstandItem) =>
  Boolean(item.answer) && item.options.some((option) => option.toLowerCase() === item.answer.toLowerCase())
  && hasChoice(text, item.answer)
  && !listsChoices(text, item);

const FIXED = new Set([
  ...Object.values(HOW_LINE), ...Object.values(CHECK_LINE), ...Object.values(WRITE_LINE), ...Object.values(STOP_LINE),
  ...Object.values(WORD_LATER), ...Object.values(REST_LINE), ...Object.values(PIECE_FALLBACK),
  lookWordsQuestion('zh'), lookWordsQuestion('en'), sentenceQuestion('zh'), sentenceQuestion('en'),
  hardQuestion('zh'), hardQuestion('en'), againLine('zh'), againLine('en'), ownWordsQuestion('zh'), ownWordsQuestion('en'),
  missingQuestion(['asks'], [], 'zh'), missingQuestion(['asks'], [], 'en'),
  missingQuestion(['who'], [{ id: 'who', text: '' }], 'zh'), missingQuestion(['who'], [{ id: 'who', text: '' }], 'en'),
  missingQuestion(['happens'], [{ id: 'happens', text: '' }], 'zh'), missingQuestion(['happens'], [{ id: 'happens', text: '' }], 'en'),
  missingQuestion(['other'], [], 'zh'), missingQuestion(['other'], [], 'en'),
]);

export const isFixedLine = (text: string) =>
  FIXED.has(text)
  || /^(?:I am here\. |我在这儿。)/.test(text)
  || /^(?:What does .+ mean\?|.+ 是什么意思？)$/.test(text);

const namesAsAnswer = (text: string, item: UnderstandItem) =>
  Boolean(item.answer) && new RegExp(`(?:答案是|应该选|choose|the answer is)\\s*${bounded(item.answer)}`, 'i').test(text);

export function photoLeaks(text: string, item: UnderstandItem): boolean {
  if (!text.trim()) return true;
  return resultEq(text) || hasFalseEquation(text) || namedAnswer.test(text) || namesAsAnswer(text, item);
}

const answerLeaks = (text: string, item: UnderstandItem) => {
  if (!item.answer) return false;
  const numeric = /^\d+$/.test(item.answer);
  const present = hasChoice(text, item.answer) || (numeric && spokenNumbers(text).includes(Number(item.answer)));
  if (numeric && !present) return namedAnswer.test(text);
  return leaksFinalAnswer(text, teachItem(item));
};

export function lineLeaks(text: string, item: UnderstandItem): boolean {
  if (!text.trim()) return true;
  if (scoldsChild(text) || calculation(text, item) || namesOneChoice(text, item)) return true;
  if (!praise.test(text) && verdict.test(text)) return true;
  if (listsChoices(text, item)) return false;
  return answerLeaks(text, item);
}

export function safeLine(text: string, item: UnderstandItem, fallback: string): string {
  if (isFixedLine(text)) return text;
  return lineLeaks(text, item) ? fallback : text;
}

export const explainLeaks = (text: string, item: UnderstandItem) => {
  if (lineLeaks(text, item) || text.includes(item.meaning)) return true;
  return item.parts.filter((part) => part.text && text.includes(part.text)).length > 1;
};
