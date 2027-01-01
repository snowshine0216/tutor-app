import type { UnderstandItem } from '../types';

export const amIsAreItem = (): UnderstandItem => ({
  id: 'choice', n: 1, subject: 'english',
  sentence: 'She ___ my teacher.',
  options: ['am', 'is', 'are'],
  keywords: [{ word: 'teacher', meaning: '老师' }],
  parts: [{ id: 'who', text: '她在说她的老师' }, { id: 'asks', text: '空里填哪个词' }],
  meaning: '她在说她的老师，空里填哪个词？',
  answer: 'is',
});

export const aAnItem = (): UnderstandItem => ({
  id: 'choice', n: 2, subject: 'english',
  sentence: 'I see ___ orange.',
  options: ['a', 'an'],
  keywords: [{ word: 'orange', meaning: '橙子' }],
  parts: [{ id: 'who', text: '我看见一个橙子' }, { id: 'asks', text: '空里填哪个词' }],
  meaning: '我看见一个橙子，空里填哪个词？',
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
