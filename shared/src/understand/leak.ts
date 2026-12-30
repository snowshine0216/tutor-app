import { leaksFinalAnswer, type TeachItem } from '../teach';
import { hasFalseEquation, spokenEquations } from '../teach/math-claims';
import { scoldsChild } from '../teach/tone';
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
const printed = (item: UnderstandItem) => [item.sentence, ...item.options].join(' ');
const fold = (text: string) => text.normalize('NFKC').replace(/[−–]/g, '-').replace(/\s+/g, '');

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

const listsChoices = (text: string, item: UnderstandItem) =>
  item.options.length > 1 && item.options.every((option) => text.toLowerCase().includes(option.toLowerCase()));

const namesOneChoice = (text: string, item: UnderstandItem) =>
  Boolean(item.answer) && item.options.some((option) => option.toLowerCase() === item.answer.toLowerCase())
  && new RegExp(item.answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(text)
  && !listsChoices(text, item);

export function lineLeaks(text: string, item: UnderstandItem): boolean {
  if (!text.trim()) return true;
  if (scoldsChild(text) || calculation(text, item) || namesOneChoice(text, item)) return true;
  if (!praise.test(text) && verdict.test(text)) return true;
  if (listsChoices(text, item)) return false;
  return Boolean(item.answer) && leaksFinalAnswer(text, teachItem(item));
}

export function safeLine(text: string, item: UnderstandItem, fallback: string): string {
  return lineLeaks(text, item) ? fallback : text;
}

export const explainLeaks = (text: string, item: UnderstandItem) => {
  if (lineLeaks(text, item) || text.includes(item.meaning)) return true;
  return item.parts.filter((part) => part.text && text.includes(part.text)).length > 1;
};
