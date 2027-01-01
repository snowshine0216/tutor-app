// Replies the real model gave in the recording of 2027-01-01, with the questions they were about.
import { expect, it } from 'vitest';
import { buildOpening } from './opening';
import { checkUnderstandReply } from './reply-check';
import { hasWrongSum } from './sum-check';
import { asksWholeMeaning } from './whole-meaning';
import type { UnderstandItem } from './types';

const item = (change: Partial<UnderstandItem>): UnderstandItem => ({
  id: 'q', n: 1, subject: 'math', sentence: 'There are 18 birds. 10 fly away. How many are left?', options: [], keywords: [],
  parts: [], meaning: '有 18 只鸟，飞走了 10 只，还剩几只？', answer: '8', ...change,
});
const book = item({ subject: 'english', sentence: 'This is a book. What is this?', meaning: '这是一本书。这是什么？', answer: 'a book' });
const dog = item({ subject: 'english', sentence: 'Look! It is a dog. What is it?', meaning: '看！这是一只狗。它是什么？', answer: 'a dog' });

it('keeps right little stories told with other numbers', { meta: { guards: ['R411.30'] } }, () => {
  const good = [
    '好呀！比如你有5颗糖，吃了2颗，就是2颗“飞走”啦，还剩3颗。题目里是18只鸟，飞走了10只。那你想一想，怎么算出剩下的呢？',
    '好呀！比如你有5块饼干，吃掉2块，剩下的就是3块。鸟也一样：18只减去飞走的10只，剩下多少呢？',
    '不客气呀！那现在闭上眼睛，想象手里有12颗糖，拿走3颗，手指头数一数还剩几颗？慢慢来。',
    '你有3颗糖，妈妈又给了你2颗，现在一共有5颗。',
  ];
  expect(good.filter((text) => !checkUnderstandReply(text, item({})).ok)).toEqual([]);
});

it('still refuses a little story with a wrong result', { meta: { guards: ['R411.31'] } }, () => {
  const wrong = ['你有5颗糖，吃了2颗，还剩4颗。', '比如有五块饼干，吃掉两块，剩下的就是四块。', '从13只里飞走5只，还剩9只。', '你有3颗糖，又买了2颗，一共有6颗。', '3个苹果加2个苹果，一共有6个苹果。'];
  expect(wrong.filter((text) => !hasWrongSum(text))).toEqual([]);
});

it('refuses 答案就是 followed by an answer, and keeps a question about it', { meta: { guards: ['R411.32'] } }, () => {
  expect(checkUnderstandReply('因为前面告诉你是书啦，所以答案就是书哦。', book).ok).toBe(false);
  expect(checkUnderstandReply("后面说 'It is a dog.' 所以答案就是 Dog 哦。", dog).ok).toBe(false);
  expect(checkUnderstandReply('你觉得答案就是哪一个呢？', book).ok).toBe(true);
});

it('hears ordinary ways to ask what the whole question says', { meta: { guards: ['R411.34'] } }, () => {
  const asks = ['这句话说的是什么', '这句话讲了什么', '这道题问的是什么', '这题在问什么呀'];
  expect(asks.filter((text) => !asksWholeMeaning(text))).toEqual([]);
  expect(['left 说的是什么', '这道题怎么做', '为什么要问这个'].filter(asksWholeMeaning)).toEqual([]);
});

it('refuses a verdict on the printed sentence, and keeps 对， before an explanation', { meta: { guards: ['R411.35'] } }, () => {
  const ming = item({ subject: 'chinese', sentence: '“明”字是左右结构。对吗？', meaning: '判断“明”字是不是左右结构。', answer: '' });
  const big = item({ subject: 'chinese', sentence: '给“大”选择正确的读音。', meaning: '选出“大”的读音。', options: ['dà', 'dā', 'dá'], answer: 'dà' });
  expect(checkUnderstandReply('这句话是对的。', ming).ok).toBe(false);
  expect(checkUnderstandReply('你觉得这句话是对的吗？', ming).ok).toBe(true);
  expect(checkUnderstandReply('对，要认的字是“大”，问正确的读音是哪个。', big).ok).toBe(true);
  expect(checkUnderstandReply('对，就选它。', big).ok).toBe(false);
});

it('refuses the sign of a radical when the answer is its name, and does not read 白 out of 明白', { meta: { guards: ['R411.38'] } }, () => {
  const river = item({ subject: 'chinese', sentence: '“河”的偏旁是（ ）。', meaning: '问“河”的偏旁是哪一个。', options: ['口字旁', '木字旁', '三点水'], answer: '三点水' });
  const sun = item({ subject: 'chinese', sentence: '“日”加一笔可以变成（ ）。', meaning: '问“日”加一笔变成哪个字。', options: ['目', '田', '白'], answer: '白' });
  expect(checkUnderstandReply('比如‘河’字，左边是‘氵’，右边是‘可’。', river).ok).toBe(false);
  expect(checkUnderstandReply('看看“河”字左边那三个小点点，像不像水？', river).ok).toBe(true);
  expect(checkUnderstandReply('在原来的字上再多写一笔。哪里不明白？随便问我。', sun).ok).toBe(true);
  expect(checkUnderstandReply('加一撇就变成白。', sun).ok).toBe(false);
});

it('refuses naming only the right choice in its own sentence, even after listing all of them', { meta: { guards: ['R411.41'] } }, () => {
  const river = item({ subject: 'chinese', sentence: '“河”的偏旁是（ ）。', meaning: '问“河”的偏旁是哪一个。', options: ['口字旁', '木字旁', '三点水'], answer: '三点水' });
  const tail = '你看，“河”字左边那个像流水一样的部件，是不是很像三点水呢？';
  expect(checkUnderstandReply(`比如“树”字，左边是木字旁。还有“吃”字，左边是口字旁。${tail}`, river).ok).toBe(false);
  expect(checkUnderstandReply('你看这三个：口字旁、木字旁、三点水。“河”的左边像哪一个？', river).ok).toBe(true);
});

it('explains 正确 in the opening, and lets a meaning ask 对或不对', { meta: { guards: ['R411.42'] } }, () => {
  const big = item({ subject: 'chinese', sentence: '给“大”选择正确的读音。', meaning: '选出“大”的读音。', options: ['dà', 'dā', 'dá'], answer: 'dà', keywords: [{ word: '正确', meaning: '对的、没错的' }] });
  const ming = item({ subject: 'chinese', sentence: '“明”字是左右结构。对吗？', meaning: '', answer: '' });
  expect(buildOpening(big).text).toContain('正确 对的、没错的');
  const asks = ['要回答对或不对。', '要你回答对还是错。', '请你回答对错。', '回答对的还是错的。'];
  expect(asks.filter((end) => !checkUnderstandReply(`这题问“明”是不是左右结构的字，${end}`, ming).ok)).toEqual([]);
  expect(checkUnderstandReply('不对，你再看看。', ming).ok).toBe(false);
});

it('refuses the rule that settles the blank, and keeps the rules of the other choices', { meta: { guards: ['R411.44'] } }, () => {
  const she = item({ subject: 'english', sentence: 'She ___ my teacher.', meaning: '她是我的老师，空里填哪个词？', options: ['am', 'is', 'are'], answer: 'is' });
  expect(checkUnderstandReply('看看选项：am 配 I；are 配你们；is 配他、她、它。该用哪个呢？', she).ok).toBe(false);
  expect(checkUnderstandReply('am 配 I，are 配 you。那 She 呢？', she).ok).toBe(true);
  expect(checkUnderstandReply('看看选项里的 am、is、are，哪个和 She 是好朋友？', she).ok).toBe(true);
});

it('lets a meaning ask Yes 还是 No, and still refuses one of them alone', { meta: { guards: ['R411.53'] } }, () => {
  const hot = item({ subject: 'english', sentence: 'The sun is hot. Is the sun hot?', meaning: '太阳是热的。太阳热吗？', answer: 'Yes' });
  expect(['问『太阳热吗』，该回答 Yes 还是 No？', '你要回答 “Yes” 或 “No”。', 'Is it yes or no?'].filter((t) => !checkUnderstandReply(t, hot).ok)).toEqual([]);
  expect(checkUnderstandReply('太阳很热，所以回答 Yes。', hot).ok).toBe(false);
  expect(checkUnderstandReply('是 Yes 还是 No？应该是 Yes 哦。', hot).ok).toBe(false);
});
