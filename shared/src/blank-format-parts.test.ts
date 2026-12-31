import { describe, expect, it } from 'vitest';
import { expectLinearGrowth } from './test-growth';
import { blankFills } from './blank-fills';
import { readBlankReply } from './blank-reply';
import type { BlankInfo } from './blank-parse';

const makeBlank = (sentence: string, answer: string, pattern: string, accepted: string[] = []): BlankInfo => {
  const filled = blankFills(sentence, pattern, answer, '', accepted);
  expect(filled.readings.length, `no readings for "${sentence}" / "${pattern}" / "${answer}"`).toBeGreaterThan(0);
  return { sentence, answer, accepted: filled.accepted, readings: filled.readings };
};

const checkBareParts = (house: BlankInfo, banana: BlankInfo): void => {
  expect(readBlankReply(house, 'o')).toEqual({ kind: 'part', letters: 'o' });
  expect(readBlankReply(house, 'oh')).toEqual({ kind: 'part', letters: 'o' });
  expect(readBlankReply(house, 'um, o')).toEqual({ kind: 'part', letters: 'o' });
  expect(readBlankReply(banana, 'o')).toEqual({ kind: 'part', letters: 'o' });
  expect(readBlankReply(banana, 'oh').kind).not.toBe('part');
  expect(readBlankReply(banana, 'a n')).toEqual({ kind: 'part', letters: 'an' });
};

const checkIndexedParts = (house: BlankInfo): void => {
  const unindexed = readBlankReply(house, 'the blank is O');
  expect(unindexed).toEqual({ kind: 'part', letters: 'o' });
  expect('at' in unindexed).toBe(false);
  expect(readBlankReply(house, 'the second blank is U')).toEqual({ kind: 'part', letters: 'u', at: 1 });
  expect(readBlankReply(house, '第二个空填 U')).toEqual({ kind: 'part', letters: 'u', at: 1 });
  expect(readBlankReply(house, '第二个空格填 U')).toEqual({ kind: 'part', letters: 'u', at: 1 });
  expect(readBlankReply(house, '第二个空格里填 U')).toEqual({ kind: 'part', letters: 'u', at: 1 });
  expect(readBlankReply(house, '第二个空是 U')).toEqual({ kind: 'part', letters: 'u', at: 1 });
  expect(readBlankReply(house, '第二个字母是 U')).toEqual({ kind: 'part', letters: 'u', at: 1 });
  expect(readBlankReply(house, 'the second one is U')).toEqual({ kind: 'part', letters: 'u', at: 1 });
  expect(readBlankReply(house, 'the first blank is O')).toEqual({ kind: 'part', letters: 'o', at: 0 });
  expect(readBlankReply(house, 'the third blank is E')).toEqual({ kind: 'unclear' });
};

const checkMultiAndPlural = (house: BlankInfo, banana: BlankInfo): void => {
  expect(readBlankReply(house, 'the first blank is O, the second blank is U')).toEqual({ kind: 'right', answer: 'ou' });
  expect(readBlankReply(house, 'the second blank is U, the first blank is O')).toEqual({ kind: 'right', answer: 'ou' });
  expect(readBlankReply(house, 'the first blank is A, the second blank is B')).toEqual({ kind: 'letters', letters: 'ab', plain: true });
  expect(readBlankReply(house, '第一个空填 O，第二个空填 U')).toEqual({ kind: 'right', answer: 'ou' });
  expect(readBlankReply(banana, 'the first blank is A, the second blank is A')).toEqual({ kind: 'unclear' });
  expect(readBlankReply(house, 'the first blank is O, the first blank is U')).toEqual({ kind: 'unclear' });
  expect(readBlankReply(house, 'the blanks are O U')).toEqual({ kind: 'right', answer: 'ou' });
  expect(readBlankReply(house, 'the letters are O U')).toEqual({ kind: 'right', answer: 'ou' });
  expect(readBlankReply(house, 'the blanks are A B')).toEqual({ kind: 'letters', letters: 'ab', plain: true });
  expect(readBlankReply(house, 'the letters are house')).toEqual({ kind: 'right', answer: 'house' });
  expect(readBlankReply(house, 'the blanks are O')).toEqual({ kind: 'unclear' });
};

const checkGuardsAndFull = (house: BlankInfo): void => {
  expect(readBlankReply(house, 'o u')).toEqual({ kind: 'right', answer: 'ou' });
  expect(readBlankReply(house, 'house')).toEqual({ kind: 'right', answer: 'house' });
  expect(readBlankReply(house, 'oh I see')).toEqual({ kind: 'unclear' });
  expect(readBlankReply(house, 'no, o')).toEqual({ kind: 'no' });
  expect(readBlankReply(house, 'yes, o')).toEqual({ kind: 'unclear' });
};

describe('T112b: parts of longer blanks', () => {
  const houseBlank = makeBlank('It is a h _ _ s e.', 'ou', 'h__se', ['house']);
  const bananaBlank = makeBlank('I eat a b _ n _ n _.', 'aaa', 'b_n_n_', ['banana']);

  it('reads single letters, ordinals, combined openings, and guards edge phrases', { meta: { guards: ['R310.3'] } }, () => {
    checkBareParts(houseBlank, bananaBlank);
    checkIndexedParts(houseBlank);
    checkMultiAndPlural(houseBlank, bananaBlank);
    checkGuardsAndFull(houseBlank);
  });

  it('reads a 180-word reply full of openings in under 50 ms', { meta: { guards: ['R310.4'] } }, () => {
    const words = Array.from({ length: 45 }, () => 'the blank is a').join(' ');
    expect(words.split(/\s+/).length).toBe(180);
    const reply = readBlankReply(houseBlank, words);
    expect(reply).toEqual({ kind: 'unclear' });
    expectLinearGrowth((n) => {
      readBlankReply(houseBlank, Array.from({ length: n }, () => 'the blank is a').join(' '));
    }, { start: 10, maxN: 45, label: 'readBlankReply openings' });
  });

  it('reads 第N个是 across all eight ordinals like 第N个空是', { meta: { guards: ['R310.24'] } }, () => {
    const longBlank = makeBlank('a _ _ _ _ _ _ _ _ z', 'bcdefghi', 'a________z', ['abcdefghiz']);
    const ords = ['一', '二', '三', '四', '五', '六', '七', '八'];
    for (let i = 0; i < ords.length; i++) {
      expect(readBlankReply(longBlank, `第${ords[i]}个是 U`)).toEqual(readBlankReply(longBlank, `第${ords[i]}个空是 U`));
      expect(readBlankReply(longBlank, `第${ords[i]}个是 U`)).toEqual({ kind: 'part', letters: 'u', at: i });
    }
    expect(readBlankReply(houseBlank, '第二个是 U')).toEqual({ kind: 'part', letters: 'u', at: 1 });
    expect(readBlankReply(houseBlank, '第三个是 U')).toEqual({ kind: 'unclear' });
  });
});
