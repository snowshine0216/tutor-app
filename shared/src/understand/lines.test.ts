import { expect, it } from 'vitest';
import { praisePresent, tellLines } from './lines';

it('writes one full stop when the photo call already ended a part with one', { meta: { guards: ['R404.16'] } }, () => {
  const parts = [{ id: 'who' as const, text: '有一个字叫“河”。' }, { id: 'asks' as const, text: '问它的偏旁是什么。' }];
  expect(tellLines(parts)).toBe('有一个字叫“河”。问它的偏旁是什么。');
  expect(praisePresent(['who', 'asks'], parts, 'zh')).toBe('对，有一个字叫“河”，问它的偏旁是什么。');
});
