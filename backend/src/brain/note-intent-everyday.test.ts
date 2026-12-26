// T128 (ASK): everyday ways to ask for the method that the first word lists missed, next to reading requests that look alike.
import { expect, it } from 'vitest';
import { shouldFetchNotes } from './note-intent';

const fetches = (question: string) => shouldFetchNotes({ question, assessment: { kind: 'none' }, word: null, pronounce: null });

const HELP = [
  '怎么标声调', '声调怎么标', '怎么认时间', '怎么认钟表', '怎么看时间', '怎么用凑十法', '凑十法怎么用', '怎么找规律', '怎么背乘法表',
  '这个空怎么写', '这一空怎么写', '第二空怎么写', '答案怎么写', '算式怎么写', '第一步是什么', '第一步怎么走', '第二步呢', '然后呢', '用加法还是减法', '用什么方法',
  '有什么方法', '造句题我不懂', '这句造句我不会', '怎么检查', '怎么验算', '怎么变成复数', '怎么加s', '什么时候用 is', 'am 和 is 有什么区别',
  'what should I write', 'what do I write here', 'what do I put here', 'what should I choose', 'how come', 'how do I tell the time', 'how do I use make ten',
  'how do I write the answer', 'when do I use is', "what's the first step", 'what is the rule', 'how does it work',
];
const READ = [
  '这个词怎么用', '怎么用英语说', '这句话怎么用中文说', '这个字怎么写', '树怎么写', '这个字怎么认', '怎么认这个字', '怎么看不见字', '怎么拼写', '怎么背课文',
  '第一步是什么意思', '第一步怎么读', '这个声调怎么读', '声调我不会', '什么时候吃饭', '然后呢这个字怎么读', '你怎么了', '怎么变成这样了', '怎么找不到老师',
  'what should I read', 'what do I say', 'how do I write this word', 'how do I say the answer', 'when can I play', 'what is the first word', 'how do I use this word',
];

it('ASK: everyday questions about the method, the first step or what to write get notes', { meta: { guards: ['R332.8'] } }, () => {
  expect(HELP.filter((q) => !fetches(q))).toEqual([]);
});

it('ASK: reading, writing one character and chat that look alike get no notes', { meta: { guards: ['R332.9'] } }, () => {
  expect(READ.filter(fetches)).toEqual([]);
});
