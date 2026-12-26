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

it('ASK: a reading, word or chat request that also names a step, a rule or a use gets no notes', { meta: { guards: ['R332.13'] } }, () => {
  const read = [
    '读一下第一步', '翻译第一步', '第一步读给我听', '帮我念第二步', '第一步里的这个字我不认识', '解释一下第一步里的词', '第一步上面写的什么',
    '用中文还是英文读', '用中文说还是用英文说', '用普通话还是方言念', '这两个词有什么区别', '这两个字有什么不一样', '什么时候用这个词', '造句这两个字我不会读', '造句这个词我不会读', '造句两个字是什么意思',
    '有什么区别是什么意思', '什么方法是什么意思', '答案怎么读', '答案怎么写的英语怎么说', '算式怎么读', '时间怎么读', '钟表的英文怎么说', '乘法口诀怎么读', '这个方法怎么读',
    'read the first step', 'can you read the first step', 'what does the rule mean', 'read the rule to me', 'say the first step again', 'translate the second step',
    'when do I use this word', 'how do I spell the answer', 'how do I pronounce the answer', 'what should I write in Chinese', 'which letter does the first step say',
    '什么时候能玩', '什么时候下课', '然后呢你去哪了', '有什么好玩的', '你用什么写字', '怎么加不了好友',
  ];
  expect(read.filter(fetches)).toEqual([]);
});
