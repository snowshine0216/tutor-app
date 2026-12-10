import { describe, it, expect } from 'vitest';
import { pinyinOf, pinyinSpeech, pinyinSteps, writableOf } from './chinese';

describe('语文 helpers on the Check page (D32)', () => {
  it('怎么写 is offered for the characters of the right answer', () => {
    expect(writableOf('树')).toBe('树');
    expect(writableOf('树木 shù mù')).toBe('树木');
    expect(writableOf('shù')).toBe('');
  });
  it('怎么拼 is offered when every syllable of the right answer is pinyin', () => {
    expect(pinyinOf('shù mù').map((p) => p.syllable)).toEqual(['shù', 'mù']);
    expect(pinyinOf('树')).toEqual([]);
    expect(pinyinOf('shù 树')).toEqual([]);
    expect(pinyinOf('xuéxiào').map((p) => p.syllable)).toEqual(['xué', 'xiào']); // review: written without spaces
    expect(pinyinOf('cat')).toEqual([]); // English words are not pinyin
  });
  it('shows 声母 + 韵母 → syllable, the tone and the rules that apply', () => {
    const [shu] = pinyinOf('shù');
    expect(pinyinSteps(shu)).toEqual({ formula: 'sh + u → shù', notes: ['第四声，声调标在 u 上'] });
    const [xue] = pinyinOf('xué');
    expect(pinyinSteps(xue).notes).toContain('ü 遇到 x 去掉两点，写成 ue');
    const [gui] = pinyinOf('guì');
    expect(pinyinSteps(gui).notes).toContain('i、u 在一起，声调标在后面的 i 上');
    const [zhi] = pinyinOf('zhī');
    expect(pinyinSteps(zhi)).toEqual({ formula: 'zhī', notes: ['整体认读音节，直接读，不用拼', '第一声，声调标在 i 上'] });
    const [ma] = pinyinOf('ma');
    expect(pinyinSteps(ma).notes).toEqual(['轻声，不标声调']);
  });
  it('the spoken line names 声母, 韵母 and 声调', () => {
    expect(pinyinSpeech(pinyinOf('shù'))).toBe('shù：声母 sh，韵母 u，第四声。');
    expect(pinyinSpeech(pinyinOf('zhī'))).toBe('zhī：整体认读音节，第一声。');
  });
});
