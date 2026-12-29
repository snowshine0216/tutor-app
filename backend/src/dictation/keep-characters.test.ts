import { expect, it } from 'vitest';
import { keepCorrection } from './keep';

it('caps character edits inside one word and across separate hunks', { meta: { guards: ['R383.60'] } }, () => {
  expect.soft(keepCorrection('I like cats', 'I like thenwewenttotheparkandplayedwithmyfriendsallday')).toBe(false);
  expect.soft(keepCorrection('we like cats and dogs in town', 'we like rabbits and monkeys in town')).toBe(false);
  expect(keepCorrection('we like cats and dogs in town', 'we like rabbits and dogs in town')).toBe(true);
  expect(keepCorrection('good morning', 'good evening')).toBe(true);
  expect(keepCorrection('I like cats', 'I like cats' + 'x'.repeat(50_000))).toBe(false);
});

it('keeps approved stutters exempt from the character budget', { meta: { guards: ['R383.61'] } }, () => {
  expect(keepCorrection('树叶树叶树叶黄了', '树叶黄了')).toBe(true);
  expect(keepCorrection('树叶树叶黄了', '树叶黄了')).toBe(true);
  expect(keepCorrection('cats cats rabbits run', 'cats rabbits jog')).toBe(true);
});
