import { describe, expect, it } from 'vitest';
import { itemKeys, pairItems } from './items';

describe('itemKeys: an item is its number and its order among the items with that number', () => {
  it('numbers the steps of a word problem and a second section that starts again at 1', { meta: { guards: ['R29.1'] } }, () => {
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

  it('T52: numbering that differs from the label is paired by question text (spaces and punctuation ignored)', () => {
    const label = [{ n: 1, question: '62 后面是', a: '63' }, { n: 1, question: '63 后面是', a: '64' }, { n: 1, question: '64 后面是', a: '65' }];
    const readings = [{ n: 1, question: '62后面是', a: '63' }, { n: 2, question: '63 后面是，', a: '64' }, { n: 3, question: '64 后面是', a: '65' }];
    expect(pairItems(label, readings).map((p) => p.reading?.a)).toEqual(['63', '64', '65']);
  });

  it('T52: the two steps of a word problem share the question text and pair by order within it', () => {
    const label = [{ n: 6, question: '树上有15只鸟', a: 'f' }, { n: 6, question: '树上有15只鸟', a: 'd' }];
    const readings = [{ n: 1, question: '树上有 15 只鸟', a: 'f' }, { n: 1, question: '树上有15只鸟', a: 'd' }];
    expect(pairItems(label, readings).map((p) => p.reading?.a)).toEqual(['f', 'd']);
  });

  it('T52: a question read differently falls back to its number, and a reading is used once', () => {
    const label = [{ n: 1, question: '8 + 5 =', a: '13' }, { n: 2, question: '7 + 6 =', a: '12' }];
    const readings = [{ n: 1, question: '8 + 5 =', a: '13' }, { n: 2, question: '7 + 8 =', a: '12' }];
    expect(pairItems(label, readings).map((p) => p.reading?.a)).toEqual(['13', '12']);
    expect(pairItems([label[0], { n: 1, question: 'other', a: 'x' }], [readings[0]]).map((p) => p.reading?.a)).toEqual(['13', undefined]);
  });

  it('T57 (X3-8): repeated unnamed numbers on a sheet with named steps still pair in order when their text was read differently', () => {
    const label = [
      { n: 1, part: '算式', question: '小明有 5 个', a: '5+3=8' }, { n: 1, part: '答', question: '小明有 5 个', a: '8' },
      { n: 2, question: '9 - 4 =', a: '5' }, { n: 2, question: '6 + 7 =', a: '13' },
    ];
    const readings = [
      { n: 1, part: '算式', question: '小明有 5 个', a: '5+3=8' }, { n: 1, part: '答', question: '小明有 5 个', a: '8' },
      { n: 2, question: '9 - 1 =', a: '5' }, { n: 2, question: '8 + 7 =', a: '13' },
    ];
    expect(pairItems(label, readings).map((p) => p.reading?.a)).toEqual(['5+3=8', '8', '5', '13']);
  });

  describe('v0.6.1 (R63): blanks that share a number pair by matching answer when the caller gives a match', () => {
    const same = (e: { a: string }, r: { a: string }) => e.a === r.a;
    const label = [{ n: 4, question: '写出所有的数', a: '9 10' }, { n: 4, question: '一共有几个数', a: '5' }];

    it('a reader that lists the two blanks of a number in the other order still pairs each with its own', { meta: { guards: ['R63.2'] } }, () => {
      const readings = [{ n: 4, question: '一共有（）个数', a: '5' }, { n: 4, question: '按顺序写', a: '9 10' }];
      expect(pairItems(label, readings, same).map((p) => p.reading?.a)).toEqual(['9 10', '5']);
      expect(pairItems(label, readings).map((p) => p.reading?.a)).toEqual(['5', '9 10']); // no match given: by order, as before
    });

    it('a misread blank of a swapped pair still pairs with the reading left over for its number', { meta: { guards: ['R63.1'] } }, () => {
      const readings = [{ n: 4, question: 'x', a: '6' }, { n: 4, question: 'y', a: '9 10' }];
      expect(pairItems(label, readings, same).map((p) => p.reading?.a)).toEqual(['9 10', '6']);
    });

    it('an answer match never crosses question numbers', { meta: { guards: ['R63.3'] } }, () => {
      const two = [{ n: 1, a: '5' }, { n: 2, a: '7' }];
      expect(pairItems(two, [{ n: 2, a: '5' }, { n: 1, a: '7' }], same).map((p) => p.reading?.a)).toEqual(['7', '5']);
    });
  });
});
