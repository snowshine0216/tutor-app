import { expect, it } from 'vitest';
import { between, entry, source } from './compare-fixture';
import { FILE } from './fixture';

const KEY = 'R296.8';
const base = { text: `${source('keep', KEY)}\n${source('renumber', KEY)}` };
const repaired = { text: `${source('keep', KEY)}\n${source('renumber', 'R1.1')}` };
const changes = [entry(KEY, KEY)];
const duplicate = `base ${FILE}:2: duplicate key, also declared at ${FILE}:1`;

it('clears a repaired base duplicate with a new entry', { meta: { guards: ['R296.8'] } }, () => {
  expect(between(base, { ...repaired, changes })).toEqual({ problems: [], notes: [] });
});

it('keeps a base duplicate without an entry', () => {
  expect(between(base, repaired).problems).toContain(duplicate);
});

it('keeps a base duplicate when the candidate still declares it twice', () => {
  expect(between(base, { ...base, changes }).problems).toContain(duplicate);
});

it('keeps a base duplicate when the only entry is spent', () => {
  expect(between({ ...base, changes }, { ...repaired, changes }).problems).toContain(duplicate);
});

it('keeps other base problems for an excused key', () => {
  const text = `${base.text}\nconst misplaced = { guards: ['${KEY}'] };`;
  expect(between({ text }, { ...repaired, changes }).problems).toContain(
    `base ${FILE}:3: guard metadata on something that is not a recognized test or check`,
  );
});
