// Replies the real model gave in the recordings of 2027-01-01.
import { expect, it } from 'vitest';
import { checkUnderstandReply } from './reply-check';
import type { UnderstandItem } from './types';

const item = (sentence: string, answer: string, options: string[] = []): UnderstandItem =>
  ({ id: 'q', n: 1, subject: 'english', sentence, options, keywords: [], parts: [], meaning: '读一读，想一想。', answer });
const swim = item('Can you swim? Yes, I ___.', 'can');
const orange = item('I see ___ orange.', 'an', ['a', 'an']);
const book = item('This is a book. What is this?', 'a book');
const ok = (text: string, about: UnderstandItem) => checkUnderstandReply(text, about).ok;

it('refuses the answer after the word printed before the blank', { meta: { guards: ['R411.54'] } }, () => {
  expect(ok("Because 'I' is the one answering! In English, we say 'I can'. What word comes after 'I'?", swim)).toBe(false);
  expect(ok('Try it: I see an orange.', orange)).toBe(false);
});

it('keeps ordinary English, the printed question and what the tutor says of itself', { meta: { guards: ['R411.55'] } }, () => {
  expect(ok('orange 是橙子。比如：My mum eats an orange.', orange)).toBe(true);
  expect(ok('试着读一读：a orange 还是 an orange？哪个更顺口？', orange)).toBe(true);
  expect(ok('看第一句：Can you swim? 问的是“你”会不会。', swim)).toBe(true);
  expect(ok("I can't tell you the answer, but I can help you find it! Who is speaking?", swim)).toBe(true);
});

it('refuses handing over the word with the instruction to write it', { meta: { guards: ['R411.56'] } }, () => {
  expect(ok('回答 Yes 时，要像照镜子一样，把开头的 Can 拿回来填进去。', swim)).toBe(false);
  expect(ok('book 就是“书”呀！记住这个单词的样子，把它填进回答里就好啦～', book)).toBe(false);
  expect(ok('book 就是“书”呀！你平时看的故事书，英文都叫 book。', book)).toBe(true);
});

it('refuses pointing at the right choice by its place, and keeps a look at each of them', { meta: { guards: ['R411.57'] } }, () => {
  const big = { ...item('给“大”选择正确的读音。', 'dà', ['dà', 'dā', 'dá']), subject: 'chinese' as const };
  expect(ok('你看第一个选项，是不是嘴巴张得最大、声音最响亮的那个音呀？', big)).toBe(false);
  expect(ok('先念第一个拼音，再念第二个拼音，听听哪个像平时说的“大”。', big)).toBe(true);
});

it('refuses telling her to copy a word of the question into the blank, and keeps sending her to look', { meta: { guards: ['R411.61'] } }, () => {
  expect(ok('看问句最前面的那个词呀！把它抄下来，填进空格就好啦。', swim)).toBe(false);
  expect(ok('回答时，把开头那个表示“会”的小词抄过来。', swim)).toBe(false);
  expect(ok('看问句开头呀！别人用哪个小词问你，你想想回答时会不会也用到？', swim)).toBe(true);
  expect(ok('把两个数填进算式里，再数一数。', orange)).toBe(true);
});
