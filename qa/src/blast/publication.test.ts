import { expect, it } from 'vitest';
import { requirePublications } from '../publication';

it('lets a proven Small branch publish without a task but still protects main and checks the pushed tip', { meta: { guards: ['R362.19'] } }, () => {
  const head = 'a'.repeat(40);
  const update = (sha: string, branch: string) => `refs/heads/work ${sha} refs/heads/${branch} ${'0'.repeat(40)}`;
  expect(requirePublications(update(head, 'work'), head, [], false)).toEqual([]);
  expect(() => requirePublications(update(head, 'main'), head, [], false)).toThrow(/protected/);
  expect(() => requirePublications(update('b'.repeat(40), 'work'), head, [], false)).toThrow(/tip/);
  expect(() => requirePublications(update(head, 'work'), head, [], true)).toThrow(/task/);
});
