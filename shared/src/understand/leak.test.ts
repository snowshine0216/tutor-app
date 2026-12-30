import { expect, it } from 'vitest';
import { birdsItem } from './__fixtures__/birds';
import { safeLine } from './leak';

it('replaces a model line that gives the answer, a calculation, or a verdict', { meta: { guards: ['R400.28'] } }, () => {
  const item = birdsItem();
  expect(safeLine('答案是 8。还剩几只？', item, '现在看整句话，它在讲什么？')).toBe('现在看整句话，它在讲什么？');
  expect(safeLine('13-5=8，对吗？', item, '现在看整句话，它在讲什么？')).toBe('现在看整句话，它在讲什么？');
  expect(safeLine('你说得对。', item, '现在看整句话，它在讲什么？')).toBe('现在看整句话，它在讲什么？');
  expect(safeLine('left 是剩下。它在讲什么？', item, '现在看整句话，它在讲什么？')).toBe('left 是剩下。它在讲什么？');
});
