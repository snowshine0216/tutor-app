import { expect, it } from 'vitest';
import { birdsItem } from './__fixtures__/birds';
import { safeLine } from './leak';

const choice = birdsItem({
  sentence: 'Which one is a pet?',
  options: ['cat', 'apple'],
  meaning: '问哪一个是宠物。选项是 cat 和 apple。',
  answer: 'cat',
  keywords: [{ word: 'pet', meaning: '宠物' }],
  parts: [{ id: 'asks', text: '问哪一个是宠物' }, { id: 'who', text: '选项是 cat 和 apple' }],
});

const blank = birdsItem({
  sentence: '13 - 8 = □',
  meaning: '13 - 8 等于多少？',
  answer: '5',
  keywords: [],
  parts: [{ id: 'asks', text: '13 - 8 等于多少' }, { id: 'who', text: '题目是填空' }],
});

it('keeps a line that only repeats a printed calculation or the printed choices', { meta: { guards: ['R401.13'] } }, () => {
  expect(safeLine('13 - 8 等于多少？', blank, '现在看整句话，它在讲什么？')).toBe('13 - 8 等于多少？');
  expect(safeLine('选项是 cat 和 apple。', choice, '现在看整句话，它在讲什么？')).toBe('选项是 cat 和 apple。');
});

it('still replaces a result or one choice named as the answer', { meta: { guards: ['R401.14'] } }, () => {
  expect(safeLine('13 - 8 = 5。', blank, '现在看整句话，它在讲什么？')).toBe('现在看整句话，它在讲什么？');
  expect(safeLine('答案是 cat。', choice, '现在看整句话，它在讲什么？')).toBe('现在看整句话，它在讲什么？');
});
