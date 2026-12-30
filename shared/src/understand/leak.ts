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

const verdict = /答对|答错|对了|错了|不对|正确|说得对|you(?:'re| are) right|\bwrong\b|\bcorrect\b/i;
const calculation = (text: string) => spokenEquations(text).length > 0 || /\d\s*[+\-−×÷*/=]\s*\d/.test(text);

export function lineLeaks(text: string, item: UnderstandItem): boolean {
  if (!text.trim()) return true;
  if (scoldsChild(text) || verdict.test(text) || calculation(text) || hasFalseEquation(text)) return true;
  return Boolean(item.answer) && leaksFinalAnswer(text, teachItem(item));
}

export function safeLine(text: string, item: UnderstandItem, fallback: string): string {
  return lineLeaks(text, item) ? fallback : text;
}
