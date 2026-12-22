import { expect, it } from 'vitest';
import { activityAfter, activityLabel } from './activity';
it('shows processing after a recognized answer and listening after an empty recognition', { meta: { guards: ['R80.1'] } }, () => {
  expect(activityAfter('hearing', { type: 'userText', text: 'cousin', final: true })).toBe('thinking');
  expect(activityLabel('thinking')).toContain('请稍等');
  expect(activityAfter('hearing', { type: 'userText', text: '', final: true })).toBe('listening');
});
