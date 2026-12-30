import { expect, it } from 'vitest';
import { startUnderstand, stepUnderstand, type UnderstandItem } from '@tutor/shared';
import { publicUnderstandTurn } from './turn';

const item: UnderstandItem = {
  id: 'page', n: 1, subject: 'math', sentence: '13 - 5 = □', options: [], keywords: [],
  parts: [{ id: 'all', text: '算 13 减 5' }], meaning: '算 13 减 5，把得数填进方框。', answer: '8',
};

const lastTurn = (asked: UnderstandItem) => {
  const hard = [1, 2, 3, 4].reduce((out) => stepUnderstand(out.state, { type: 'dont_understand' }), startUnderstand(asked));
  return publicUnderstandTurn(stepUnderstand(hard.state, { type: 'child', text: '好' }), 'session');
};

it('never sends the page a meaning that was too telling to say', { meta: { guards: ['R404.43'] } }, () => {
  const solved = lastTurn({ ...item, meaning: '13 - 5 = 8。' });
  expect(solved.ended).toBe(true);
  expect(JSON.stringify(solved)).not.toContain('= 8');
  expect(lastTurn(item).meaning).toBe(item.meaning);
});
