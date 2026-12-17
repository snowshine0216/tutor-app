import { expect, it } from 'vitest';
import { requirePublications } from './publication';

const commit = 'a'.repeat(40);
const record = 'refs/heads/work ' + commit + ' refs/heads/work ' + '0'.repeat(40);

it('requires a grade for every named task at the outgoing tip', () => {
  const msgs = ['feat: T40 first', 'fix: T41 T40 second'];
  expect(requirePublications(record, commit, msgs)).toEqual(['T40', 'T41']);
  expect(() => requirePublications(record, 'b'.repeat(40), msgs)).toThrow(/tip/);
  expect(() => requirePublications(record, commit, [])).toThrow(/task/);
  expect(() => requirePublications(record.replace('refs/heads/work ' + '0', 'refs/heads/main 0'), commit, msgs)).toThrow(/protected/);
  expect(requirePublications('', commit, msgs)).toEqual([]);
});
