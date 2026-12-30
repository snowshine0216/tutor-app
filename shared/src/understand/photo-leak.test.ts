import { describe, expect, it } from 'vitest';
import { aAnItem, amIsAreItem, birdsChoiceItem } from './__fixtures__/choice-items';
import { photoLeaks } from './photo-leak';
import type { UnderstandItem } from './types';

const item = (sentence: string, answer: string, options: string[] = []): UnderstandItem => ({ ...birdsChoiceItem(), sentence, answer, options });

describe('photoLeaks', () => {
  it('keeps meanings that ask for the answer or repeat a printed equation', { meta: { guards: ['R404.4'] } }, () => {
    expect(photoLeaks('问正确答案是哪个？', item('Which one is right?', 'B', ['A', 'B']))).toBe(false);
    expect(photoLeaks('空里应该选哪个词？', amIsAreItem())).toBe(false);
    expect(photoLeaks('8 + 5 = 13，对吗？', item('8 + 5 = 13. Is it right?', 'Yes'))).toBe(false);
    expect(photoLeaks('□ 加 5 等于 13，□ 是几？', item('□ + 5 = 13', '8'))).toBe(false);
    expect(photoLeaks('3 + 4 = 7，照样子写一个。', item('3 + 4 = 7. Write one more.', ''))).toBe(false);
  });

  it('refuses a meaning that gives the result', { meta: { guards: ['R404.5'] } }, () => {
    expect(photoLeaks('13 减 5 等于 8。', item('13 - 5 = □', '8'))).toBe(true);
    expect(photoLeaks('10 减 5 等于 5。', item('10 - 5 = □', '5'))).toBe(true);
    expect(photoLeaks('8 加 5 等于 13。', item('□ + 5 = 13', '8'))).toBe(true);
  });

  it('refuses a meaning that fills the blank or gives one choice', { meta: { guards: ['R404.6'] } }, () => {
    expect(photoLeaks('I see an orange.', aAnItem())).toBe(true);
    expect(photoLeaks('“河”的偏旁是三点水。', item('“河”的偏旁是（ ）。', '三点水', ['三点水', '口字旁']))).toBe(true);
    expect(photoLeaks('晚上，树什么地方有鸟？', item('晚上，树（ ）有鸟。', '上', ['上', '下']))).toBe(false);
    expect(photoLeaks('鸟在树上。', item('鸟在树（ ）。', '上', ['上', '下']))).toBe(true);
  });
});
