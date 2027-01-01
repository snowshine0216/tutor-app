import { expect, it } from 'vitest';
import { aAnItem, amIsAreItem, birdsChoiceItem } from './__fixtures__/choice-items';
import { photoLeaks } from './photo-leak';
import { checkUnderstandReply } from './reply-check';
import type { UnderstandItem } from './types';

const birds = (): UnderstandItem => ({
  id: 'b1', n: 1, subject: 'math',
  sentence: 'There are 13 birds. 5 fly away. How many are left?',
  options: [], keywords: [{ word: 'fly away', meaning: '飞走' }, { word: 'left', meaning: '剩下' }],
  parts: [], meaning: '有 13 只鸟，飞走了 5 只，还剩几只？', answer: '8',
});

const choice = (): UnderstandItem => ({
  id: 'c1', n: 1, subject: 'english',
  sentence: 'Which one is a pet?',
  options: ['cat', 'apple'],
  meaning: '问哪一个是宠物。选项是 cat 和 apple。',
  answer: 'cat',
  keywords: [{ word: 'pet', meaning: '宠物' }],
  parts: [{ id: 'asks', text: '问哪一个是宠物' }, { id: 'who', text: '选项是 cat 和 apple' }],
});

const blank = (): UnderstandItem => ({
  id: 'bl1', n: 1, subject: 'math',
  sentence: '13 - 8 = □',
  options: [],
  meaning: '13 - 8 等于多少？',
  answer: '5',
  keywords: [],
  parts: [{ id: 'asks', text: '13 - 8 等于多少' }, { id: 'who', text: '题目是填空' }],
});

it('does not treat an inside orange or 8 inside 18 as the answer', { meta: { guards: ['R402.6'] } }, () => {
  expect(checkUnderstandReply('orange 是橙子。', aAnItem()).ok).toBe(true);
  expect(checkUnderstandReply('有 18 只鸟。', birdsChoiceItem()).ok).toBe(true);
  expect(checkUnderstandReply('choose an.', aAnItem()).ok).toBe(false);
  expect(checkUnderstandReply('答案是 8。', birdsChoiceItem()).ok).toBe(false);
});

it('lets the photo translation repeat printed numbers and choices, and refuses only a named answer or a result', { meta: { guards: ['R402.7'] } }, () => {
  expect(photoLeaks('有 18 只鸟', birdsChoiceItem())).toBe(false);
  expect(photoLeaks('选项是 am、is 和 are', amIsAreItem())).toBe(false);
  expect(photoLeaks('我看见一个橙子', aAnItem())).toBe(false);
  expect(photoLeaks('答案是 8', birdsChoiceItem())).toBe(true);
  expect(photoLeaks('应该选 is', amIsAreItem())).toBe(true);
  expect(photoLeaks('choose is', amIsAreItem())).toBe(true);
  expect(photoLeaks('13 - 8 = 5', birdsChoiceItem())).toBe(true);
});

it('refuses a model line that gives the answer, a calculation, or a verdict', { meta: { guards: ['R400.28'] } }, () => {
  const item = birds();
  expect(checkUnderstandReply('答案是 8。还剩几只？', item).ok).toBe(false);
  expect(checkUnderstandReply('13-5=8，对吗？', item).ok).toBe(false);
  expect(checkUnderstandReply('你说得对。', item).ok).toBe(false);
  expect(checkUnderstandReply('left 是剩下。它在讲什么？', item).ok).toBe(true);
});

it('keeps a line that only repeats a printed calculation or the printed choices', { meta: { guards: ['R401.13'] } }, () => {
  expect(checkUnderstandReply('13 - 8 等于多少？', blank()).ok).toBe(true);
  expect(checkUnderstandReply('选项是 cat 和 apple。', choice()).ok).toBe(true);
});

it('still refuses a result or one choice named as the answer', { meta: { guards: ['R401.14'] } }, () => {
  expect(checkUnderstandReply('13 - 8 = 5。', blank()).ok).toBe(false);
  expect(checkUnderstandReply('答案是 cat。', choice()).ok).toBe(false);
});
