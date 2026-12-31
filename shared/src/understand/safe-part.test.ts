import { expect, it } from 'vitest';
import { buildOpening } from './opening';
import { checkUnderstandReply } from './reply-check';
import { safeReplyPart } from './safe-part';
import type { UnderstandItem } from './types';

const river: UnderstandItem = {
  id: 'q', n: 1, subject: 'chinese', sentence: '“河”的偏旁是（ ）。', options: ['口字旁', '木字旁', '三点水'], parts: [],
  keywords: [{ word: '偏旁', meaning: '汉字旁边表意的部分，比如“氵”“木”' }, { word: '木字旁', meaning: '像小树' }],
  meaning: '问“河”的偏旁是哪一个。', answer: '三点水',
};

it('leaves out only the sentence that gives the answer away', { meta: { guards: ['R411.46'] } }, () => {
  const said = '偏旁就像汉字的小零件，通常站在字的左边。比如带三点水的字，大多和水有关系哦。你看看“河”字的左边像什么？';
  expect(checkUnderstandReply(said, river).ok).toBe(false);
  expect(safeReplyPart(said, river)).toBe('偏旁就像汉字的小零件，通常站在字的左边。你看看“河”字的左边像什么？');
});

it('gives nothing back when little is left', { meta: { guards: ['R411.47'] } }, () => {
  expect(safeReplyPart('好呀！答案是三点水。', river)).toBeUndefined();
});

it('still explains a word whose example names the answer, without that example', { meta: { guards: ['R411.48'] } }, () => {
  const { text } = buildOpening(river);
  expect(text).toContain('偏旁 汉字旁边表意的部分。');
  expect(text).not.toContain('氵');
  expect(text).toContain('木字旁 像小树');
});
