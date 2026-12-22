import { expect, it } from 'vitest';
import { pooled } from './pool';

const later = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// Items finish in reverse order, so stable output cannot come from completion order.
const delays = [30, 25, 20, 15, 10, 5];

const trace = async (fail: readonly number[] = []) => {
  const seen = { started: [] as number[], emitted: [] as string[], running: 0, most: 0 };
  const work = async (ms: number, i: number) => {
    seen.started.push(i);
    seen.most = Math.max(seen.most, ++seen.running);
    await later(ms);
    seen.running -= 1;
    if (fail.includes(i)) throw Error(`item ${i}`);
    return `done ${i}`;
  };
  const error = await pooled(delays, 3, work, (line) => seen.emitted.push(line)).then(() => undefined, (e: Error) => e.message);
  return { ...seen, error };
};

it('runs every item with at most the limit at once and emits results in item order', async () => {
  const seen = await trace();
  expect(seen.most).toBe(3);
  expect(seen.error).toBeUndefined();
  expect(seen.emitted).toEqual(delays.map((_, i) => `done ${i}`));
});

it('stops starting work after a failure, waits for what runs and reports the first failure in item order', async () => {
  const seen = await trace([1, 2]);
  expect(seen.running).toBe(0);
  expect(seen.started).toEqual([0, 1, 2]);
  expect(seen.emitted).toEqual(['done 0']);
  expect(seen.error).toBe('item 1');
});
