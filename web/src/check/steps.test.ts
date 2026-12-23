import { it, expect } from 'vitest';
import { teachingSteps } from './steps';

it('waits for the child after a hint and each short step', { meta: { guards: ['R43.1'] } }, () => {
  const result = teachingSteps({ hint_zh: '先凑成 10 吗？', explain_zh: '把6分成3和3。7加3等于10。加上3是13。' }, 'zh');
  expect(result[0]).toBe('先凑成 10 吗？');
  expect(result[1]).toContain('把6分成3和3');
  expect(result[1]).not.toContain('13');
  expect(result.at(-1)).toContain('13');
});
