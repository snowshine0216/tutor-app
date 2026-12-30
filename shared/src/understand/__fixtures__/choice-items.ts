import type { UnderstandItem } from '../types';

export const amIsAreItem = (): UnderstandItem => ({
  id: 'choice', n: 1, subject: 'english',
  sentence: 'She ___ my teacher.',
  options: ['am', 'is', 'are'],
  keywords: [{ word: 'teacher', meaning: '老师' }],
  parts: [{ id: 'who', text: 'She is talking about her teacher' }, { id: 'asks', text: 'which word fills the blank' }],
  meaning: 'She is talking about her teacher, and we choose the word for the blank.',
  answer: 'is',
});

export const aAnItem = (): UnderstandItem => ({
  id: 'choice', n: 2, subject: 'english',
  sentence: 'I see ___ orange.',
  options: ['a', 'an'],
  keywords: [{ word: 'orange', meaning: '橙子' }],
  parts: [{ id: 'who', text: 'I see an orange' }, { id: 'asks', text: 'which word fills the blank' }],
  meaning: 'I see an orange, and we choose the word for the blank.',
  answer: 'an',
});

export const birdsChoiceItem = (): UnderstandItem => ({
  id: 'choice', n: 3, subject: 'math',
  sentence: 'There are 18 birds. How many are left?',
  options: ['6', '8', '9'],
  keywords: [{ word: 'left', meaning: '剩下' }],
  parts: [{ id: 'who', text: '有 18 只鸟' }, { id: 'asks', text: '问还剩几只' }],
  meaning: '有 18 只鸟，问还剩几只？',
  answer: '8',
});

export const blankMinusItem = (): UnderstandItem => ({
  id: 'blank', n: 4, subject: 'math',
  sentence: '13 - 8 = □',
  options: [],
  keywords: [],
  parts: [{ id: 'who', text: '题目是填空' }, { id: 'asks', text: '13 - 8 等于多少' }],
  meaning: '13 - 8 等于多少？',
  answer: '5',
});

export const chineseChoiceItem = (): UnderstandItem => ({
  id: 'choice', n: 5, subject: 'chinese',
  sentence: '“河”的偏旁是（ ）。',
  options: ['口', '氵', '木'],
  keywords: [{ word: '偏旁', meaning: '字的一边' }],
  parts: [{ id: 'who', text: '题目在问河字' }, { id: 'asks', text: '问偏旁是什么' }],
  meaning: '问“河”的偏旁是什么。选项是口、氵和木。',
  answer: '氵',
});

export const unmatchedBirdsItem = (): UnderstandItem => ({
  id: 'plain', n: 6, subject: 'math',
  sentence: 'There are 18 birds.',
  options: [],
  keywords: [{ word: 'left', meaning: '剩下' }],
  parts: [{ id: 'who', text: '有一些鸟' }, { id: 'asks', text: '问有几只' }],
  meaning: '题目在说有一些鸟，问有几只。',
  answer: '18',
});
