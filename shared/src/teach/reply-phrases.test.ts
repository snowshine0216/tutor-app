import { expect, it } from 'vitest';
import { readChildUtterance } from './parse-child';
import type { TeachItem, TeachStep } from './types';

const mathItem: TeachItem = {
  id: 'm1', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5',
  check: { kind: 'arith', expr: '13-8' },
};

const step = (question: string, check: TeachStep['check'], questionZh?: string): TeachStep => ({
  goal: 'g', question, ...(questionZh ? { questionZh } : {}), check, hint: question, together: 't。',
});

it('STEP: corrections are not questions and 声 is only a unit for pinyin steps', { meta: { guards: ['R368.5'] } }, () => {
  const split = step('13 可以分成 10 和几？', { kind: 'calc', expr: '13-10', expected: 3 });
  expect(readChildUtterance('不对不对，是3', split, mathItem).kind).not.toBe('question');
  expect(readChildUtterance('不是不是，3', split, mathItem).kind).not.toBe('question');

  const tenMinusSix = { ...mathItem, question: '10 - 6 = □', correctAnswer: '4', check: { kind: 'arith' as const, expr: '10-6' } };
  const calcFour = step('10 减 6 得几？', { kind: 'calc', expr: '10-6', expected: 4 });
  expect(readChildUtterance('4声', calcFour, tenMinusSix).kind).toBe('unclear');

  const pinyinItem: TeachItem = {
    id: 'c2', kind: 'chinese', question: '弟弟（dī / dì），选正确的拼音。',
    options: ['dī', 'dì'], studentAnswer: 'dī', correctAnswer: 'dì',
  };
  const toneStep = step('“弟”是第几声？', { kind: 'accepted', accepted: ['第四声', '四声'], wrong: ['第一声', '一声'] });
  expect(readChildUtterance('4声', toneStep, pinyinItem)).toMatchObject({ kind: 'answer', match: 'step' });
});

it('STEP: reads everyday maths and English replies, wrong full sentences, and child controls', { meta: { guards: ['R368.6'] } }, () => {
  const takeTwo = step('先从 10 里拿走 8，还剩几个？', { kind: 'calc', expr: '10-8', expected: 2 });
  expect(readChildUtterance('从10里拿走8还剩2个', takeTwo, mathItem)).toMatchObject({ kind: 'answer', match: 'step' });

  const sumFive = step('2 和 3 合起来是几个？', { kind: 'calc', expr: '2+3', expected: 5 });
  expect(readChildUtterance('2加3合起来是5', sumFive, mathItem)).toMatchObject({ kind: 'answer', match: 'step' });

  const enough = step('3 够减 8 吗？', { kind: 'accepted', accepted: ['不够'], wrong: ['够'] });
  expect(readChildUtterance('3个不够减8个', enough, mathItem)).toMatchObject({ kind: 'answer', match: 'step' });
  expect(readChildUtterance('不够，8比3大', enough, mathItem)).toMatchObject({ kind: 'answer', match: 'step' });

  const mathEn: TeachItem = {
    id: 'me1', kind: 'math_en', question: 'There are 13 birds. 5 fly away. How many are left?',
    studentAnswer: '18', correctAnswer: '8', check: { kind: 'arith', expr: '13-5' },
  };
  const opStep = step('用加法还是减法？', { kind: 'accepted', accepted: ['减法'], wrong: ['加法'] });
  expect(readChildUtterance('减法，13-5', opStep, mathEn)).toMatchObject({ kind: 'answer', match: 'step' });

  const transfer: TeachItem = {
    id: 'm3', kind: 'math_zh', question: '小红有 10 块积木，小蓝有 4 块积木，小红给小蓝几块两人一样多？',
    studentAnswer: '6', correctAnswer: '3', check: { kind: 'arith', expr: '(10-4)/2' },
  };
  const diffStep = step('小红比小蓝多几块？', { kind: 'calc', expr: '10-4', expected: 6 });
  expect(readChildUtterance('多6块', diffStep, transfer)).toMatchObject({ kind: 'answer', match: 'step' });

  const frogItem: TeachItem = {
    id: 'e4', kind: 'english', question: 'I see three ___. (frog / frogs)',
    options: ['frog', 'frogs'], studentAnswer: 'frog', correctAnswer: 'frogs',
  };
  const frogStep = step('Which word fits?', { kind: 'accepted', accepted: ['frogs'], wrong: ['frog'] }, '填哪个词？');
  expect(readChildUtterance('3 frogs', frogStep, frogItem)).toMatchObject({ kind: 'answer', match: 'step' });
  expect(readChildUtterance('3 frog', frogStep, frogItem)).toMatchObject({ kind: 'answer', match: 'wrong' });

  const tomItem: TeachItem = {
    id: 'e1', kind: 'english', question: 'Tom ___ happy. (is / are)',
    options: ['is', 'are'], studentAnswer: 'are', correctAnswer: 'is',
  };
  const tomOne = step('Is Tom one person or many?', { kind: 'accepted', accepted: ['one', '一个人'], wrong: ['many', '很多'] }, 'Tom 是一个人还是很多人？');
  const tomVerb = step('Is it is or are?', { kind: 'accepted', accepted: ['is'], wrong: ['are'] }, '用 is 还是 are？');
  expect(readChildUtterance('I think it is is', tomVerb, tomItem)).toMatchObject({ kind: 'answer', match: 'step' });
  expect(readChildUtterance('Tom are happy', tomVerb, tomItem)).toMatchObject({ kind: 'answer', match: 'wrong' });
  expect(readChildUtterance('Tom is happy', tomOne, tomItem)).toMatchObject({ kind: 'answer', match: 'early_final' });

  for (const text of ['我不会算', '忘啦', '想不出来', 'idk']) {
    expect(readChildUtterance(text, enough, mathItem), text).toEqual({ kind: 'dont_know' });
  }
  expect(readChildUtterance('听不懂英文', tomOne, tomItem)).toEqual({ kind: 'dont_understand' });
  expect(readChildUtterance('等一下我数一数', enough, mathItem)).toEqual({ kind: 'wait' });
  expect(readChildUtterance('啥叫个位', enough, mathItem).kind).toBe('question');
});
