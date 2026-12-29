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

it('asking to hear it again is help, and refusing to skip never moves on', { meta: { guards: ['R373.8'] } }, () => {
  const again = ['再说一遍', '再说一次', '请再说一遍。', '再读一遍', 'say it again', 'Say that again please', '没听清', '我没听清楚', "I didn't hear"];
  expect(again.filter(text => readingIntent(text, []) !== 'help')).toEqual([]);
  const stay = ['不要跳过', '我不想跳过', '先不要下一题', '别跳过', '我还不想做下一题', "don't skip", 'Do not go next', 'not the next one'];
  expect(stay.filter(text => readingIntent(text, []) !== 'help')).toEqual([]);
  const move = ['下一题', '不会，跳过', '我不会做，下一题', '5，下一题', '跳过', 'skip', 'I want the next one', "I don't know, next one", "I don't know next one", '这题不会做下一题'];
  expect(move.filter(text => readingIntent(text, []) !== 'next')).toEqual([]);
});

it('a request to read or explain the question is help without a question mark', { meta: { guards: ['R373.12'] } }, () => {
  const help = ['这道题在问什么', '这题问的是什么', '这道题什么意思', '题目问什么', '读给我听', '念给我听', '请念一下', '请读一下', '读一读', '帮我读题', '讲讲这道题',
    '我听不懂', '看不懂', 'read it to me', 'what does it ask', 'what does this question mean', 'explain this question'];
  expect(help.filter(text => readingIntent(text, []) !== 'help')).toEqual([]);
  const answers = ['读书', '我读三年级', '听音乐', '她在读书', 'read', 'I read books', '5个', '问号'];
  expect(answers.filter(text => readingIntent(text, []) !== 'answer')).toEqual([]);
});
