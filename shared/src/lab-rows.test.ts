import { expect, it } from 'vitest';
import { labRows } from './lab-rows';

it('keeps a missing score or an out-of-range reading as an empty lab cell', { meta: { guards: ['R97.1'] } }, () => {
  const key = { key: '1', n: 1, at: 0 };
  const complete = { ok: true, items: [{ n: 1 }], score: { items: [key] } };
  const short = { ok: true, items: [], score: { items: [] } };
  const empty = { ...complete, items: [] };
  expect(labRows([complete, short, empty])[0]?.cells).toEqual([{ n: 1 }, null, null]);
});
