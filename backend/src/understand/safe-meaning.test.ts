import { expect, it } from 'vitest';
import type { UnderstandItem } from '@tutor/shared';
import { safeWholeMeaning } from './turn';

const hot: UnderstandItem = {
  id: 'q', n: 1, subject: 'english', sentence: 'The sun is hot. Is the sun hot?', options: [], keywords: [], parts: [], answer: 'Yes',
  meaning: '前面说“太阳是热的”，问“太阳热吗”，答案是“是的”。',
};

it('tells the whole meaning without the part that gives the answer', { meta: { guards: ['R411.58'] } }, () => {
  expect(safeWholeMeaning(hot)).toBe('前面说“太阳是热的”，问“太阳热吗”');
  expect(safeWholeMeaning({ ...hot, meaning: '太阳是热的。太阳热吗？' })).toBe('太阳是热的。太阳热吗？');
  expect(safeWholeMeaning({ ...hot, meaning: '答案是“是的”。' })).toBeUndefined();
});
