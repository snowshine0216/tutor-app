import { protectedToken } from './keep-numbers';
import { crossesSentence } from './keep-tokens';

const copiesOf = (heard: readonly string[], at: number, length: number, size: number): boolean =>
  Array.from({ length: length - size }, (_, i) => at + i + size)
    .every((i) => heard[i] === heard[i - size]);

const sameFragment = (heard: readonly string[], a: number, b: number, size: number): boolean =>
  b >= 0 && b + size <= heard.length
  && heard.slice(a, a + size).every((token, i) => token === heard[b + i]);

const repeatedAt = (heard: readonly string[], at: number, length: number, ends: ReadonlySet<number>): boolean =>
  [1, 2, 3, 4, 5, 6].some((size) => length % size === 0
    && (
      (sameFragment(heard, at, at - size, size) && !crossesSentence(ends, at - size, length + size))
      || (sameFragment(heard, at, at + length, size) && !crossesSentence(ends, at, length + size))
    )
    && copiesOf(heard, at, length, size));

const wholeSentence = (ends: ReadonlySet<number>, at: number, end: number, length: number): boolean =>
  (at === 0 || ends.has(at)) && (end === length || ends.has(end));

export const removesRepeat = (heard: readonly string[], start: number, length: number, ends: ReadonlySet<number>): boolean => {
  let left = start;
  while (left > 0 && heard[left - 1] === heard[left + length - 1]) left -= 1;
  let matched = false;
  // A one-token slide gives the same surviving text when the two boundary tokens agree.
  for (let at = left; ; at += 1) {
    const end = at + length;
    if (crossesSentence(ends, at, length) || wholeSentence(ends, at, end, heard.length)) return false;
    if (repeatedAt(heard, at, length, ends)
      && !heard.slice(at, end).some((_, i) => protectedToken(heard, at + i))) matched = true;
    if (end >= heard.length || heard[at] !== heard[end]) return matched;
  }
};
