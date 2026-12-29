// Lines the first rules for R367.155 to R367.159 still judged wrongly, and look-alikes that must stay allowed.
import { expect, it } from 'vitest';
import { assertsOnePrintedOption, statesOnlyWorksheetKey } from './final-answer';
import { recapStatesWrongAnswer } from './offered-answer';
import { readChildUtterance } from './parse-child';
import { wordOperationFits } from './question-operation';
import type { TeachItem, TeachStep } from './types';

const minus: TeachItem = { id: 'm', kind: 'math_zh', question: '13 - 8 = □', correctAnswer: '5', studentAnswer: '6', check: { kind: 'arith', expr: '13-8' } };
const mia: TeachItem = { id: 'e', kind: 'english', question: 'Mia ___ happy. (am / is / are)', correctAnswer: 'is', studentAnswer: 'are', options: ['am', 'is', 'are'] };

it('PLAN: a recap may ask about a number of the way, not about another result or the wrong option', { meta: { guards: ['R367.162'] } }, () => {
  const wrong = ['答案为什么是6？', '为什么等于6？', '你怎么得到 6 的？', '你怎么知道是 6？', '为什么剩 6 个？', '为什么写 7？', '最后写上6，对吗？', '为什么最后得到了6？', '为什么最后是8？', '结果是 3 吗？'];
  const fine = ['你先做了什么？', '你怎么得到 10 的？', '为什么剩 2 个？', '为什么答案是 5？', '你是怎么算出 5 的？', '为什么先算 10 减 8？', '你是怎么算出2的？', '最后一步你怎么算 2 加 3 的？'];
  expect(wrong.filter((q) => !recapStatesWrongAnswer(q, minus, [10, 3, 2]))).toEqual([]);
  expect(fine.filter((q) => recapStatesWrongAnswer(q, minus, [10, 3, 2]))).toEqual([]);
  expect(['Why is it are?', 'Why does Mia need are?', 'Why do we use am here?'].filter((q) => !recapStatesWrongAnswer(q, mia))).toEqual([]);
  expect(['How do you know?', 'Why is it “is”?', 'Is Mia one person or many?', 'What are you looking at first?'].filter((q) => recapStatesWrongAnswer(q, mia))).toEqual([]);
});

it('PLAN: the operation is read from other everyday verbs, and 剩下的 names a number, not a subtraction', { meta: { guards: ['R367.163'] } }, () => {
  const rows: [string, number, boolean][] = [
    ['小红有8个，小明给了她2个，现在有几个？', 10, true], ['比8多2是几？', 6, false], ['比8少2是几？', 6, true], ['8加几凑成10？', 18, false], ['8加几凑成10？', 2, true],
    ['小红有 9 朵，小明有 5 朵，小红多几朵？', 14, false], ['小红有 9 朵，小明有 5 朵，小红多几朵？', 4, true],
    ['凑好的 10 再加剩下的 3，一共是几？', 7, false], ['凑好的 10 再加剩下的 3，一共是几？', 13, true],
    ['剩下的 3 和 5 加起来是几？', 2, false], ['剩下的 3 和 5 加起来是几？', 8, true],
    ['比 5 多 3 是几？', 8, true], ['5 比 3 多几？', 2, true], ['8 要凑成 10，还差几？', 2, true],
  ];
  expect(rows.filter(([q, value, fits]) => wordOperationFits(q, value) !== fits)).toEqual([]);
});

it('PLAN: a wrong 写上, a denied say, and an option as the last word are read for any name', { meta: { guards: ['R367.164'] } }, () => {
  expect(statesOnlyWorksheetKey('2加3等于5，那就写上6。', minus)).toBe(false);
  expect(['2加3等于5，所以要填的是3。', '答案是5，空格里是8。'].filter((line) => statesOnlyWorksheetKey(line, minus))).toEqual([]);
  expect(statesOnlyWorksheetKey('Never say is.', mia)).toBe(false);
  expect(statesOnlyWorksheetKey('Mia is happy.', mia)).toBe(true);
  expect(['Is it is?', 'How about is?', 'Would is work here?'].filter((q) => !assertsOnePrintedOption(q, mia))).toEqual([]);
  expect(['Is Mia one person or many?', 'Mia is one person or two?', 'is or are?', 'How many people are we talking about?', 'How many people are there?', 'How many people is Mia?'].filter((q) => assertsOnePrintedOption(q, mia))).toEqual([]);
});

it('STEP: a complete early comparison counts with 我觉得 or 答案是 before it', { meta: { guards: ['R367.165'] } }, () => {
  const item: TeachItem = { id: 'c', kind: 'math_zh', question: '11 ○ 17', correctAnswer: '<', studentAnswer: '>', check: { kind: 'compare', left: '11', right: '17' } };
  const tens: TeachStep = { goal: '比', question: '11 和 17 的十位一样吗？', hint: '看左边？', together: '一样。', check: { kind: 'accepted', accepted: ['一样'], wrong: ['不一样'] } };
  const said = ['我觉得11小于17', '我觉得17大于11', '答案是11小于17'].map((text) => readChildUtterance(text, tens, item));
  expect(said).toEqual(said.map(() => expect.objectContaining({ kind: 'answer', match: 'early_final' })));
  expect(readChildUtterance('我觉得11大于17', tens, item)).not.toMatchObject({ kind: 'answer' });
});

it('STEP: a true sum on the way to a comparison advances the step that asked for it', { meta: { guards: ['R367.166'] } }, () => {
  const item: TeachItem = { id: 'c', kind: 'math_zh', question: '8 + 3 ○ 17', correctAnswer: '<', studentAnswer: '>', check: { kind: 'compare', left: '8+3', right: '17' } };
  const sum: TeachStep = { goal: '算', question: '8加3等于几？', hint: '几？', together: '11。', check: { kind: 'calc', expr: '8+3', expected: 11 } };
  const match = (text: string) => { const said = readChildUtterance(text, sum, item); return said.kind === 'answer' ? said.match : said.kind; };
  expect(['8加3等于11', '8+3=11', '11', '8+3=12', '12', '11小于17', '8加3小于17'].map(match)).toEqual(['step', 'step', 'step', 'wrong', 'wrong', 'early_final', 'early_final']);
});
