import { expect, it } from 'vitest';
import { readingIntent } from './reading-followup';

it('keeps explanation requests distinct from checking a guess', { meta: { guards: ['R373.6'] } }, () => {
  const options = ['a. am', 'b. is', 'c. are'];
  for (const question of ['why is it is?', 'when do I use am', 'am 和 is 有什么区别', 'before 怎么读']) {
    expect(readingIntent(question, options), question).toBe('help');
  }
  expect(readingIntent('is it grandfather?', options)).toBe('check');
  expect(readingIntent('is it grandfather', options)).toBe('check');
});

it('defers every way of asking whether a guess is right, and requests for the answer', { meta: { guards: ['R373.7'] } }, () => {
  const checks = ['我写对了吗', '我做对没有', '是不是5', '是5吗', '答案是5吗？', '帮我检查一下', '这样写行吗', 'Is 5 correct?', 'Did I get it right?',
    '告诉我答案', '看答案', '答案是什么', '正确答案是多少', 'Tell me the answer', "What's the answer?"];
  expect(checks.filter(text => readingIntent(text, []) !== 'check')).toEqual([]);
  const help = ['先算哪个', '是不是用加法', '这个字是什么意思', '怎么检查', '这题是问还剩几个吗', '5是怎么算出来的'];
  expect(help.filter(text => readingIntent(text, []) !== 'help')).toEqual([]);
  const answers = ['答案是5', '我觉得是八', '等于五吧', '我写的是 7', '是 grandfather'];
  expect(answers.filter(text => readingIntent(text, []) !== 'answer')).toEqual([]);
  expect(readingIntent('我要换一题', [])).toBe('next');
});
