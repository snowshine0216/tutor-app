import { expect, it } from 'vitest';
import { pageBusy } from './read-busy';

it('does not treat talk speech as page busy, and still waits for a tapped reading', { meta: { guards: ['R404.32'] } }, () => {
  expect(pageBusy({ key: '', state: 'loading' }, 'idle')).toBe(false);
  expect(pageBusy({ key: 'read:en:q', state: 'loading' }, 'idle')).toBe(true);
  expect(pageBusy({ key: '', state: 'idle' }, 'thinking')).toBe(true);
});
