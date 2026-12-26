// T128 part 5 (ASK): rule-based shouldFetchNotes in brain/note-intent.ts and parity of needsHelp/asksMethod.
import { describe, expect, it } from 'vitest';
import { asksMethod, needsHelp } from './reading-intent';
import { isMethodQuestion, shouldFetchNotes, type ExplainTurn } from './note-intent';

const base: ExplainTurn = { question: '', assessment: { kind: 'none' }, word: null, pronounce: null };
const check = (q: string) => shouldFetchNotes({ ...base, question: q });

const MUST_FALSE = [
  '教我读', '教我读这句话', 'help me read this', 'can you help me read',
  '提示写了什么', '提示是什么意思', 'read the hint', "I don't know what it says",
  "I don't know the word", '解释一下 before', 'uncle 我不懂', '这个单词我不会',
  '这几个字我不会', '讲一下题目', '树怎么写', '怎么了', '你怎么不说话',
];

const MUST_TRUE = [
  '怎么连线', '怎么圈', '怎么画', '怎么回答', '第三题怎么写', '这个题怎么写',
  '这个词我不会填', '不知道写什么字', '帮帮我', '太难了',
  'how do I choose', 'how do I answer this', 'teach me', "I'm stuck", 'I’m stuck',
];

const EXTRA_FALSE = [
  '这个词怎么念', '苹果的英文怎么说', 'cat 怎么拼', '帮我念一下第一句',
  '大声读给我听', '这一段翻译成中文', '这里写的啥字', '这个字母我忘了怎么读',
  '这个字怎么写好看', '这首诗是什么意思', '我不知道 happy 是啥', 'banana 我不认识',
  '这两个词我都不懂', 'how do you spell apple', 'how to pronounce this', 'what does red mean',
  'say it again slowly', '你怎么还没开始', '这题的提示是什么', '帮我把题目读一遍',
];

const EXTRA_TRUE = [
  '这道题咋算', '这题咋填', '第一题怎么写', '那道题怎么写',
  '怎么排顺序', '怎么比较大小', '这个字我不知道怎么填', '这里不知道选哪个词',
  '我不知道该写哪个字', '给我一点提示吧', '来个提示', '提示一下',
  '为什么不能选 a', '为啥不是 5', '我真的不会做', '我卡住了',
  '教我一下这题', 'give me a hint please', 'how should I solve this', 'can you teach me how to compare',
];

const OLD_ASKS_METHOD = /怎么(?:做|解题|解决|算|想|解(?:[？?。]|$))|如何(?:做|解|算)|提示|下一步|how (?:do|can|to).*?(?:solve|do|work out|calculate)|hint|next step/i;
const OLD_NEEDS_HELP = /什么意思|啥意思|意思呀|的意思|怎么(?:读|念)|读什么|念什么|不(?:太)?懂|没懂|没明白|听不明白|看不明白|没听懂|没看懂|不明白|不会|不知道|翻译|解释|讲的是什么|what.*mean|how (?:do you|to) (?:read|pronounce|say)|pronounce|translate|don[’']?t get|meaning|don['’]?t (?:understand|know|get it)|do not understand|confused|can['’]?t understand/i;

describe('note-intent rules (T128 part 5)', () => {
  it('ASK: shouldFetchNotes returns false for all required reading, word, hint-question and chat phrases', { meta: { guards: ['R330.92'] } }, () => {
    expect(MUST_FALSE.map((q) => [q, check(q)])).toEqual(MUST_FALSE.map((q) => [q, false]));
  });

  it('ASK: shouldFetchNotes returns true for all required doing-verb, question-write, fill-exception and help phrases', { meta: { guards: ['R330.93'] } }, () => {
    expect(MUST_TRUE.map((q) => [q, check(q)])).toEqual(MUST_TRUE.map((q) => [q, true]));
  });

  it('ASK: shouldFetchNotes returns false for 20 additional child reading and word phrases', { meta: { guards: ['R330.94'] } }, () => {
    expect(EXTRA_FALSE.map((q) => [q, check(q)])).toEqual(EXTRA_FALSE.map((q) => [q, false]));
  });

  it('ASK: shouldFetchNotes returns true for 20 additional child explaining and hint phrases', { meta: { guards: ['R330.95'] } }, () => {
    expect(EXTRA_TRUE.map((q) => [q, check(q)])).toEqual(EXTRA_TRUE.map((q) => [q, true]));
  });

  it('ASK: needsHelp and asksMethod keep their exact behaviour on all part 5 phrases', { meta: { guards: ['R330.96'] } }, () => {
    const all = [...MUST_FALSE, ...MUST_TRUE, ...EXTRA_FALSE, ...EXTRA_TRUE];
    expect(all.map((s) => [s, asksMethod(s)])).toEqual(all.map((s) => [s, OLD_ASKS_METHOD.test(s)]));
    expect(all.map((s) => [s, needsHelp(s)])).toEqual(all.map((s) => [s, OLD_ASKS_METHOD.test(s) || OLD_NEEDS_HELP.test(s)]));
  });

  it('ASK: shouldFetchNotes defaults to false for plain statements and unmatched phrases', { meta: { guards: ['R330.97'] } }, () => {
    const plain = ['好的', '谢谢老师', '我写完了', 'ok', '13', 'blue', '你好呀', '嗯'];
    expect(plain.map((q) => [q, check(q)])).toEqual(plain.map((q) => [q, false]));
  });
});

it('ASK: stuck phrases get notes; using, saying or translating a word does not', { meta: { guards: ['R330.99'] } }, () => {
  const stuck = ['我做不出来', '想不出来', '我算不出来', '这题好难', '能帮我吗', 'I need help', 'this is too hard', 'can you show me', "I can't do it", 'what should I do'];
  const word = ['这个词怎么用', '怎么用英语说', '这句话怎么用中文说', '能帮我读一下吗', '帮我念题目', 'show me the word', "I can't read it", '读不出来'];
  const fetches = (question: string) => shouldFetchNotes({ question, assessment: { kind: 'none' }, word: null, pronounce: null });
  expect(stuck.filter((q) => !fetches(q))).toEqual([]);
  expect(word.filter(fetches)).toEqual([]);
});

const P6_FALSE = [
  "I don't know what this means", "I don't know what it means", 'explain what it means',
  'show me how to read it', 'show me how to say it', '给我读一下提示', '给我念提示',
  '怎么朗读', '怎么跟读', '怎么把这句话读出来', '英语怎么讲', '能帮我朗读吗',
  '这个字怎么认', '这个字我不会写', '这个拼音我不会', '解释词语',
  "I don't know these words", '我不知道它说什么', '不知道题目在说什么',
];
const P6_TRUE = [
  'how do you do it', 'how do you do this', 'how do you solve this', 'What do I do',
  '再讲一次', '帮我一下', 'help', 'how?',
];

describe('note-intent rules (T128 part 6)', () => {
  it('ASK: shouldFetchNotes returns false for part 6 reading, meaning, word, pinyin and character-writing phrases', { meta: { guards: ['R331.1'] } }, () => {
    expect(P6_FALSE.filter(check)).toEqual([]);
  });

  it('ASK: shouldFetchNotes returns true for part 6 method, re-explain and help phrases', { meta: { guards: ['R331.2'] } }, () => {
    expect(P6_TRUE.filter((q) => !check(q))).toEqual([]);
  });
});

it('ASK: already read, sounding out and what is written, and choosing or changing the answer', { meta: { guards: ['R331.13'] } }, () => {
  const read = ['can you help me with the reading', "I don't know what's written here", "I don't know these letters", 'help me sound it out', '不知道上面写的是什么', '不会发音', '这句我不会说', '这个字为什么这么读',
    '我读了，这个字不会读', 'I read it but what does it mean', '怎么数笔画', '为什么念 an'];
  const help = ['读题了还是不会做', '题目我读了，不懂', '我认真想了还是不会', "I don't know which word to choose", "I read it but I don't get it", '读完了，怎么做', '读了两遍还是不懂', '怎么改', '怎么组词', '怎么造句', 'hint please',
    'I already read the question but I need help', 'which one should I pick'];
  expect(read.filter(check)).toEqual([]);
  expect(help.filter((q) => !check(q))).toEqual([]);
});

it('ASK: everyday reading requests get no notes and everyday help requests get them', { meta: { guards: ['R331.14'] } }, () => {
  const read = ["how do I read it? I don't know", 'help me, how do I read it', "I don't understand, how do I read this", 'I read it wrong, help me', '不知道上面写什么', "I don't know how it sounds", '这个英文我不懂',
    '生字太难了', '声调我不会', '解释一下题目里的词', '给我听提示', '题目写了啥', '英语我看不懂', 'can I read it to you', 'did I read it right'];
  const help = ['选哪个', '填什么', '这里填什么', '讲一下这题', '讲一下这道题', '没读懂', 'which one', 'what goes here', '怎么开始', "it's hard", '应该选什么', '这个空填啥', '我读懂了，可是不会做', 'I have read it. what goes here',
    '哪里错了', '我错在哪', '选a还是b', '要填几', 'I do not know', 'tell me how', 'give me a clue', 'what is the answer', 'where did I go wrong'];
  expect(read.filter(check)).toEqual([]);
  expect(help.filter((q) => !check(q))).toEqual([]);
});

it('ASK: a reading request wins over choosing and filling, and an English question can be hard', { meta: { guards: ['R331.16'] } }, () => {
  const read = ['which one do I read', 'which one says cat', 'which one means happy', '选a还是b，怎么读', '选什么意思', '填什么意思', '怎么开始读',
    '看不懂英文', '看不懂字', '这句话我看不懂', '单词太难了', '上面写什么字', 'explain it in Chinese', 'can you help me read'];
  const help = ['这道英语题我不懂', '英语题我不懂', '英语作业我不懂', '英文题我看不懂', '填什么词', '选哪个字', 'please help', 'can you help', '答案是什么', '我不太会', '有点难', '哪儿错了', '讲这道题', '是a还是b', "I'm not sure"];
  expect(read.filter(check)).toEqual([]);
  expect(help.filter((q) => !check(q))).toEqual([]);
});

it('ASK: isMethodQuestion follows the same order as shouldFetchNotes, including which word to choose', { meta: { guards: ['R341.22'] } }, () => {
  const asks = ['which word should I choose, is?', '写哪个字，is？', 'I do not know', 'when do I use is'] as const;
  const answers = ['is', 'which one do I read', 'how do I read it'] as const;
  expect(asks.map((q) => [q, isMethodQuestion(q), check(q)])).toEqual(asks.map((q) => [q, true, true]));
  expect(answers.map((q) => [q, isMethodQuestion(q)])).toEqual(answers.map((q) => [q, false]));
});
