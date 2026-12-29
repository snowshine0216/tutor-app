import type { GradedItem } from './types';
import { toAscii } from './width';

type Form = 'addition' | 'subtraction' | 'predecessor' | 'tens_ones';
type Evaluate = (text: unknown) => number | null;

const requested = (it: GradedItem): { form: Form; target: string } | null => {
  const q = toAscii(it.question).replace(/\s/g, '');
  const target = q.match(/表示(?:中间的数)?[“”"「」]?([0-9]+)/)?.[1];
  const form = /个十和.*个一/.test(q) ? 'tens_ones' : /加法算式/.test(q) ? 'addition' : /减法算式/.test(q) ? 'subtraction' : /前一?个数/.test(q) ? 'predecessor' : null;
  if (target && form) return { target, form };
  return it.check?.kind === 'representation' ? it.check : null;
};

const expressionMatches = (answer: string, target: number, form: Form, evaluate: Evaluate): boolean => {
  const normal = toAscii(answer).replace(/\s/g, '');
  const [expr, result, extra] = normal.split('=');
  if (extra !== undefined || (result !== undefined && evaluate(result) !== target)) return false;
  const shape = form === 'addition' ? /^\d+(?:\+\d+)+$/ : /^\d+(?:-\d+)+$/;
  return shape.test(expr ?? '') && evaluate(expr) === target;
};

const matches = (answer: string, target: number, form: Form, evaluate: Evaluate, number: Evaluate): boolean => {
  if (form === 'tens_ones') {
    const parts = toAscii(answer).replace(/\s/g, '').match(/^([0-9零一二两三四五六七八九十]+)个十和([0-9零一二两三四五六七八九]+)个一$/);
    return !!parts && number(parts[1]) === Math.floor(target / 10) && number(parts[2]) === target % 10;
  }
  if (form !== 'predecessor') return expressionMatches(answer, target, form, evaluate);
  const description = toAscii(answer).replace(/\s/g, '').match(/^([0-9零〇一二两三四五六七八九十百]+)的?前一?个数$/);
  return Boolean(description && number(description[1]) === target + 1);
};

const example = (target: number, form: Form): string => {
  if (form === 'tens_ones') return `${Math.floor(target / 10)}个十和${target % 10}个一`;
  if (form === 'predecessor') return `${target + 1}的前一个数`;
  return form === 'addition' ? `${target}+0` : `${target + 1}-1`;
};

export const verifyRepresentation = (it: GradedItem, evaluate: Evaluate, number: Evaluate): GradedItem | null => {
  const request = requested(it);
  if (!request) return null;
  const target = evaluate(request.target);
  if (target === null || !Number.isInteger(target) || target < 0) return { ...it, suspect: true };
  const check = { kind: 'representation' as const, ...request };
  const answer = String(it.student_answer ?? '').trim();
  const key = matches(it.correct_answer, target, request.form, evaluate, number) ? it.correct_answer : example(target, request.form);
  if (!answer) return { ...it, check, is_correct: false, error_type: 'blank', correct_answer: key };
  const ok = matches(answer, target, request.form, evaluate, number);
  return { ...it, check, correct_answer: ok ? answer : key, verified: true, is_correct: ok,
    calcFixed: Boolean(it.is_correct) !== ok ? true : it.calcFixed, error_type: ok ? '' : it.error_type || 'concept' };
};
