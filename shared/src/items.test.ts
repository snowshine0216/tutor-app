import { describe, expect, it } from 'vitest';
import { itemKeys, pairItems } from './items';

describe('itemKeys: an item is its number and its order among the items with that number', () => {
  it('numbers the steps of a word problem and a second section that starts again at 1', () => {
    expect(itemKeys([{ n: 1 }, { n: 1 }, { n: 2 }, { n: 1 }])).toEqual(['1', '1.2', '2', '1.3']);
  });

  it('an item with no number takes its position, as the Lab always did', () => {
    expect(itemKeys([{}, { n: 1 }, {}])).toEqual(['1', '1.2', '3']);
  });
});

describe('pairItems: each expected item with the reading it is scored against', () => {
  const steps = [{ n: 1, part: '算式', a: '15-6=9' }, { n: 1, part: '答', a: '9' }, { n: 2, a: '5' }];

  it('a label without parts (older Lab labels) pairs the steps by order', () => {
    const label = [{ n: 1, a: 'x' }, { n: 1, a: 'y' }, { n: 2, a: 'z' }];
    expect(pairItems(label, steps).map((p) => [p.key, p.reading?.a])).toEqual([['1', '15-6=9'], ['1.2', '9'], ['2', '5']]);
  });

  it('expected items that name their step are matched by step, whatever the order of the readings', () => {
    const readings = [steps[1], steps[0], steps[2]];
    expect(pairItems(steps, readings).map((p) => [p.key, p.reading?.a])).toEqual([['1', '15-6=9'], ['1.2', '9'], ['2', '5']]);
  });

  it('an item that was not read has no reading', () => {
    expect(pairItems(steps, [steps[0]]).map((p) => p.reading?.a)).toEqual(['15-6=9', undefined, undefined]);
  });
});
