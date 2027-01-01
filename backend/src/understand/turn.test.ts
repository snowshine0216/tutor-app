import { expect, it } from 'vitest';
import type { UnderstandItem } from '@tutor/shared';
import { buildUnderstandTurn } from './turn';

const item: UnderstandItem = {
  id: 'page', n: 1, subject: 'math', sentence: '13 - 5 = □', options: [], keywords: [],
  parts: [{ id: 'all', text: '算 13 减 5' }], meaning: '算 13 减 5，把得数填进方框。', answer: '8',
};

it('never sends the page a meaning that was too telling to say', { meta: { guards: ['R404.43'] } }, () => {
  const solved = buildUnderstandTurn({
    session: 'session', item: { ...item, meaning: '13 - 5 = 8。' },
    text: '算 13 减 5', language: 'zh', showMeaning: true,
  });
  expect(JSON.stringify(solved)).not.toContain('= 8');
  expect(solved.meaning).toBeUndefined();
  const safe = buildUnderstandTurn({
    session: 'session', item, text: item.meaning, language: 'zh', showMeaning: true,
  });
  expect(safe.meaning).toBe(item.meaning);
});
