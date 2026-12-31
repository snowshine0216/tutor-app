import { describe, expect, it } from 'vitest';
import { keepKeyWords, MAX_KEY_WORDS } from './words';

const birds = {
  sentence: 'There are 13 birds. 5 fly away. How many are left?',
  options: [] as string[],
  answer: '8',
};

describe('keepKeyWords', () => {
  it('keeps a whole word that stands in the question, any case, with no gaps', { meta: { guards: ['R400.1'] } }, () => {
    expect(keepKeyWords({
      ...birds,
      keywords: [{ word: 'Fly Away', meaning: '飞走' }, { word: 'left', meaning: '剩下' }],
    })).toEqual([{ word: 'Fly Away', meaning: '飞走' }, { word: 'left', meaning: '剩下' }]);
  });

  it('drops a word that is not in the question or its options', { meta: { guards: ['R400.2'] } }, () => {
    expect(keepKeyWords({
      ...birds,
      keywords: [{ word: 'remain', meaning: '剩下' }, { word: 'left', meaning: '剩下' }],
    })).toEqual([{ word: 'left', meaning: '剩下' }]);
  });

  it('keeps a word that stands in an option', { meta: { guards: ['R400.3'] } }, () => {
    expect(keepKeyWords({
      sentence: 'Who is she?',
      options: ['sister', 'grandfather'],
      answer: 'sister',
      keywords: [{ word: 'grandfather', meaning: '爷爷' }],
    })).toEqual([{ word: 'grandfather', meaning: '爷爷' }]);
  });

  it('drops a word that is only a piece of a longer word', { meta: { guards: ['R400.4'] } }, () => {
    expect(keepKeyWords({
      sentence: 'The leftover cards stay here.',
      options: [],
      answer: '',
      keywords: [{ word: 'left', meaning: '剩下' }],
    })).toEqual([]);
  });

  it('drops a phrase whose parts are split in the question', { meta: { guards: ['R400.5'] } }, () => {
    expect(keepKeyWords({
      ...birds,
      keywords: [{ word: 'fly left', meaning: '飞走剩下' }],
    })).toEqual([]);
  });

  it('keeps up to MAX_KEY_WORDS (20) words, keeps more than four, and drops doubles', { meta: { guards: ['R400.6'] } }, () => {
    const many = Array.from({ length: 24 }, (_, i) => `w${String.fromCharCode(97 + (i % 26))}${i}`);
    expect(MAX_KEY_WORDS).toBe(20);
    const kept = keepKeyWords({
      ...birds,
      keywords: [
        { word: 'birds', meaning: '鸟' }, { word: 'Birds', meaning: '小鸟' },
        { word: 'fly', meaning: '飞' }, { word: 'away', meaning: '离开' },
        { word: 'left', meaning: '剩下' }, { word: 'many', meaning: '多少' },
      ],
    });
    expect(kept.map((k) => k.word)).toEqual(['birds', 'fly', 'away', 'left', 'many']);
    expect(kept[0]!.meaning).toBe('鸟'); // the first of two doubles stays
    expect(keepKeyWords({ sentence: many.join(' '), options: [], answer: '', keywords: many.map((word) => ({ word, meaning: '词' })) })).toHaveLength(20);
  });

  it('drops a word that is the answer', { meta: { guards: ['R400.7'] } }, () => {
    expect(keepKeyWords({
      sentence: 'This is my father\'s sister. She is my ___.',
      options: ['aunt', 'uncle', 'cousin'],
      answer: 'aunt',
      keywords: [{ word: 'aunt', meaning: '阿姨' }, { word: 'sister', meaning: '姐妹' }],
    })).toEqual([{ word: 'sister', meaning: '姐妹' }]);
  });

  it('drops a word whose Chinese gives the answer', { meta: { guards: ['R400.8'] } }, () => {
    expect(keepKeyWords({
      ...birds,
      keywords: [{ word: 'left', meaning: '还剩 8 只' }, { word: 'birds', meaning: '鸟' }],
    })).toEqual([{ word: 'birds', meaning: '鸟' }]);
  });

  it('keeps a Chinese hard word that stands in a Chinese question', { meta: { guards: ['R400.9'] } }, () => {
    expect(keepKeyWords({
      sentence: '一共有 13 只鸟，飞走了 5 只，还剩几只？',
      options: [],
      answer: '8',
      keywords: [{ word: '一共', meaning: '总共' }, { word: '比……多', meaning: '更多' }],
    })).toEqual([{ word: '一共', meaning: '总共' }]);
  });

  it('keeps a whole word that stands in a possessive form', { meta: { guards: ['R400.36'] } }, () => {
    expect(keepKeyWords({
      sentence: "This is my father's sister.",
      options: ['aunt', 'uncle', 'cousin'],
      answer: 'aunt',
      keywords: [{ word: 'father', meaning: '爸爸' }],
    })).toEqual([{ word: 'father', meaning: '爸爸' }]);
  });
});

it('drops a key word that is only a number or a sign, and keeps a word with a number in it', { meta: { guards: ['R404.12'] } }, () => {
  const keywords = [{ word: '14', meaning: '被减数' }, { word: '□', meaning: '要填的空' }, { word: '13只', meaning: '13 只' }, { word: '多几', meaning: '大多少' }];
  expect(keepKeyWords({ sentence: '14 比 13只 多几？□', options: [], keywords, answer: '1' }).map((k) => k.word)).toEqual(['13只', '多几']);
});
