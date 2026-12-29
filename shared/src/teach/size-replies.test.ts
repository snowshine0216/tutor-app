// The family voice trial of 29 December: “7 比较大” was right and was not understood.
import { expect, it } from 'vitest';
import { readChildUtterance } from './parse-child';
import type { TeachItem, TeachStep } from './types';

const item: TeachItem = { id: 'a', kind: 'math_zh', question: '7 + 6 =', correctAnswer: '13', studentAnswer: '12', check: { kind: 'arith', expr: '7+6' } };
const ask = (question: string, accepted = '7', wrong = '6'): TeachStep =>
  ({ goal: '比', question, hint: '先看两个数，哪一个大一些？', together: '7 比 6 大。', check: { kind: 'accepted', accepted: [accepted], wrong: [wrong] } });
const reader = (step: TeachStep) => (text: string) => {
  const said = readChildUtterance(text, step, item);
  return said.kind === 'answer' ? said.match : said.kind;
};

it('STEP: a number with 大 or 小 answers which number is bigger or smaller', { meta: { guards: ['R367.169'] } }, () => {
  const right = ['7大', '7 比较大。', '7 比较大。7 比较大。', '七大', '7更大', '7比6大', '我觉得7大', '7这个数大', '7'];
  const wrong = ['6大', '6 比较大。', '6比7大', '6'];
  ['7 和 6 中，哪个数大？', '7 和 6，哪个大？', '看一看，哪个数字比较大？'].forEach((question) => {
    expect([question, ...right.map(reader(ask(question)))]).toEqual([question, ...right.map(() => 'step')]);
    expect([question, ...wrong.map(reader(ask(question)))]).toEqual([question, ...wrong.map(() => 'wrong')]);
  });
  const smaller = reader(ask('7 和 6 中，哪个数小？', '6', '7'));
  expect(['6小', '6 比较小', '6比7小', '7小', '7比6小'].map(smaller)).toEqual(['step', 'step', 'step', 'wrong', 'wrong']);
});

it('STEP: 大 or 小 without a clear number, or a third number, is asked again and never judged', { meta: { guards: ['R367.170'] } }, () => {
  expect(['比较大。', '大', '9大', '7大还是6大'].map(reader(ask('7 和 6 中，哪个数大？'))).filter((kind) => ['step', 'wrong'].includes(kind))).toEqual([]);
  expect(['8大', '8比3大'].map(reader(ask('13 的个位 3 和 8 比，哪个数大？', '8', '3')))).not.toContain('wrong');
});
