import type { UnderstandItem } from '../types';

export const birdsItem = (more: Partial<UnderstandItem> = {}): UnderstandItem => ({
  id: 'photo',
  n: 1,
  subject: 'math',
  sentence: 'There are 13 birds. 5 fly away. How many are left?',
  options: [],
  keywords: [
    { word: 'fly away', meaning: '飞走' },
    { word: 'left', meaning: '剩下' },
  ],
  parts: [
    { id: 'who', text: '有 13 只鸟' },
    { id: 'happens', text: '飞走了 5 只' },
    { id: 'asks', text: '还剩几只' },
  ],
  meaning: '有 13 只鸟，飞走了 5 只，还剩几只？',
  answer: '8',
  ...more,
});
