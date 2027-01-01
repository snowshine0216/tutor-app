import { spokenEquations } from '../teach/math-claims';
import type { UnderstandItem } from './types';

export const fold = (text: string) => text.normalize('NFKC').replace(/[−–]/g, '-').replace(/\s+/g, '');
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const resultEq = (text: string) =>
  /\d\s*[+\-−×÷*/]\s*\d\s*=\s*-?\d/.test(text)
  || spokenEquations(text).some((eq) => /=\s*-?\d/.test(eq.expr) || Number.isFinite(eq.rhs));

export const bounded = (value: string) => {
  const body = escape(value);
  if (/^\d+$/.test(value)) return `(?<!\\d)${body}(?!\\d)`;
  if (/^[a-z]+$/i.test(value)) return `\\b${body}\\b`;
  return body;
};

export const hasChoice = (text: string, value: string) => new RegExp(bounded(value), 'i').test(text);

export const listsChoices = (text: string, item: UnderstandItem) =>
  item.options.length > 1 && item.options.every((option) => hasChoice(text, option));
