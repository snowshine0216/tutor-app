import { expect, it } from 'vitest';
import { fakeReader, gradeReader, readerTotals } from './reader-suite';

it('EVAL: labelled reader fixtures rescue only right replies the rules could not read', { meta: { guards: ['R367.83'] } }, async () => {
  const rows = await gradeReader(async (_, reply) => fakeReader(reply));
  expect(rows.filter((row) => row.right)).toHaveLength(25);
  expect(rows.filter((row) => !row.right)).toHaveLength(15);
  expect(readerTotals(rows)).toEqual({ right: 25, wrong: 0, ruleRead: 0 });
  expect(rows.filter((row) => /[?？]/.test(row.reply)).every((row) => !row.called)).toBe(true);
});
