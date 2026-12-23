import { describe, it, expect } from 'vitest';
import { markTone, normPinyin, samePinyin, splitPinyin, syllablesOf, toneMarkPosition } from './pinyin';

describe('samePinyin (D31: how a child writes it vs the answer key)', () => {
  it.each([
    ['shù', 'shu4'], ['shù', ' shù '], ['lǜ', 'lv4'], ['lǜ', 'lü4'], ['lǜ', 'lu:4'], ['píng guǒ', 'píngguǒ'],
    ['píng guǒ', 'ping2 guo3'], ['Shù', 'shù'], ['mā ma', 'ma1 ma'], ['mā ma', 'ma1 ma5'],
    ['jú', 'jv2'], ['qù', 'qv4'], ['xué', 'xve2'], ['yú', 'yv2'], ['nǚ', 'nv3'],
  ])('%s = %s', { meta: { guards: ['R14.1'], cases: ['samePinyin (D31: how a child writes it vs the answer key) shù = shu4', 'samePinyin (D31: how a child writes it vs the answer key) shù =  shù ', 'samePinyin (D31: how a child writes it vs the answer key) lǜ = lv4', 'samePinyin (D31: how a child writes it vs the answer key) lǜ = lü4', 'samePinyin (D31: how a child writes it vs the answer key) lǜ = lu:4', 'samePinyin (D31: how a child writes it vs the answer key) píng guǒ = píngguǒ', 'samePinyin (D31: how a child writes it vs the answer key) píng guǒ = ping2 guo3', 'samePinyin (D31: how a child writes it vs the answer key) Shù = shù', 'samePinyin (D31: how a child writes it vs the answer key) mā ma = ma1 ma', 'samePinyin (D31: how a child writes it vs the answer key) mā ma = ma1 ma5', 'samePinyin (D31: how a child writes it vs the answer key) jú = jv2', 'samePinyin (D31: how a child writes it vs the answer key) qù = qv4', 'samePinyin (D31: how a child writes it vs the answer key) xué = xve2', 'samePinyin (D31: how a child writes it vs the answer key) yú = yv2', 'samePinyin (D31: how a child writes it vs the answer key) nǚ = nv3'] } }, (a, b) => expect(samePinyin(a, b)).toBe(true));
  it.each([['shu', 'shù'], ['shú', 'shù'], ['lu4', 'lǜ'], ['zhi', 'zi']])('%s ≠ %s', (a, b) => expect(samePinyin(a, b)).toBe(false));
  it('normalises decomposed tone marks (NFD) too', () => expect(normPinyin('shù')).toBe('shù'));
});

describe('toneMarkPosition (有 a 不放过，没 a 找 o e，i u 并列标在后)', () => {
  it.each([['ao', 0], ['ou', 0], ['ie', 1], ['ui', 1], ['iu', 1], ['u', 0], ['üe', 1], ['iao', 1], ['uai', 1], ['ing', 0]])(
    '%s → %i', (f, i) => expect(toneMarkPosition(f)).toBe(i));
});

describe('markTone', () => {
  it.each([['gui', 4, 'guì'], ['liu', 2, 'liú'], ['lü', 4, 'lǜ'], ['hao', 3, 'hǎo'], ['ma', 0, 'ma']])(
    '%s + %i → %s', (b, t, out) => expect(markTone(b, t)).toBe(out));
});

describe('splitPinyin (怎么拼: 声母 + 韵母 + 声调)', () => {
  it('shù → sh + u, 4th tone', () => expect(splitPinyin('shù')).toMatchObject({ initial: 'sh', final: 'u', tone: 4, whole: false, dotsDropped: false }));
  it('xué → x + üe, 2nd tone, ü loses its dots after j q x y', () =>
    expect(splitPinyin('xué')).toMatchObject({ initial: 'x', final: 'üe', tone: 2, dotsDropped: true }));
  it('guì → g + ui, 4th tone, the mark on the second of i/u', () =>
    expect(splitPinyin('guì')).toMatchObject({ initial: 'g', final: 'ui', tone: 4, markOn: 'i' }));
  it('lǜ keeps its dots (l is not j q x y)', () => expect(splitPinyin('lǜ')).toMatchObject({ initial: 'l', final: 'ü', tone: 4, dotsDropped: false }));
  it('zhī and yī are read as a whole (整体认读音节)', () => {
    expect(splitPinyin('zhī')).toMatchObject({ whole: true, tone: 1 });
    expect(splitPinyin('yī')).toMatchObject({ whole: true, tone: 1 });
  });
  it('a syllable with no initial', () => expect(splitPinyin('ài')).toMatchObject({ initial: '', final: 'ai', tone: 4 }));
  it('only real syllables: English words are not pinyin', { meta: { guards: ['R9.1'] } }, () => {
    expect(splitPinyin('cat')).toBeNull();
    expect(splitPinyin('big')).toBeNull();
    expect(splitPinyin('xuéxiào')).toBeNull(); // two syllables: use syllablesOf first
  });
  it('tone numbers work too, and nonsense is null', () => {
    expect(splitPinyin('shu4')).toMatchObject({ initial: 'sh', final: 'u', tone: 4 });
    expect(splitPinyin('树')).toBeNull();
    expect(splitPinyin('')).toBeNull();
  });
});

describe('syllablesOf (pinyin written with or without spaces)', () => {
  it.each([
    ['xuéxiào', ['xué', 'xiào']], ['shuǐguǒ', ['shuǐ', 'guǒ']], ['shù mù', ['shù', 'mù']], ['píngguǒ', ['píng', 'guǒ']],
    ['xue2xiao4', ['xué', 'xiào']], ['shù', ['shù']], ['māma', ['mā', 'ma']],
  ])('%s → %j', (s, out) => expect(syllablesOf(s)).toEqual(out));
  it.each(['cat', 'big', 'hello', '树', ''])('%s is not pinyin', (s) => expect(syllablesOf(s)).toEqual([]));
});
