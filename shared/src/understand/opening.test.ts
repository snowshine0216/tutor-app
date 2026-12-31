import { describe, expect, it } from 'vitest';
import { buildOpening } from './opening';
import type { UnderstandItem } from './types';

const base: UnderstandItem = {
  id: 'p1', n: 1, subject: 'math',
  sentence: 'Write a 2-digit number with 3 in the ones place and 5 in the tens place.',
  options: [],
  keywords: [
    { word: '2-digit number', meaning: '两位数' },
    { word: 'digit', meaning: '数字，比如 23 有 2 和 3' },
    { word: 'ones place', meaning: '个位' },
    { word: 'tens place', meaning: '十位' },
    { word: 'Write', meaning: '写' },
  ],
  parts: [],
  meaning: '写一个两位数，个位是 3，十位是 5。',
  answer: '53',
};

describe('buildOpening (WORDS, MEANING)', () => {
  it('shows every kept word including more than four, without the whole meaning', { meta: { guards: ['R411.2'] } }, () => {
    const out = buildOpening(base);
    expect(out.language).toBe('zh');
    for (const kw of base.keywords) {
      expect(out.text).toContain(kw.word);
      expect(out.text).toContain(kw.meaning);
    }
    expect(out.text).toContain('哪里不明白？随便问我。');
    expect(out.text).not.toContain(base.meaning);
  });

  it('uses one friendly line and the same invitation when there are no key words', () => {
    const out = buildOpening({ ...base, keywords: [] });
    expect(out.text).toContain('哪里不明白？随便问我。');
    expect(out.text).not.toContain(base.meaning);
  });

  it('uses English prompt rule for English questions while keeping Chinese meanings', () => {
    const enItem: UnderstandItem = {
      ...base, subject: 'english',
      sentence: 'Draw a line from each word to what it means.',
      keywords: [{ word: 'Draw a line', meaning: '画一条线' }, { word: 'each', meaning: '每一个' }],
      meaning: '把每个单词和它的意思用线连起来。',
      answer: '',
    };
    const out = buildOpening(enItem);
    expect(out.language).toBe('en');
    expect(out.text).toContain('Draw a line 画一条线');
    expect(out.text).toContain('each 每一个');
    expect(out.text).not.toContain(enItem.meaning);
    expect(out.text).toMatch(/ask me anything/i);
  });

  it('drops lettered answer keywords, unsafe meanings, and avoids doubled punctuation (B6)', { meta: { guards: ['R411.6'] } }, () => {
    const lettered: UnderstandItem = {
      ...base, subject: 'english', sentence: 'She ___ my teacher.', options: ['A. am', 'B. is', 'C. are'],
      keywords: [{ word: 'is', meaning: '是' }, { word: 'teacher', meaning: '老师' }],
      meaning: '她是我的老师。', answer: 'B. is',
    };
    expect(buildOpening(lettered).text).toContain('teacher 老师');
    expect(buildOpening(lettered).text).not.toContain('is 是');
    const badSum: UnderstandItem = {
      ...base, sentence: 'There are 13 birds. 5 fly away. How many are left?',
      keywords: [{ word: 'left', meaning: '2+3=6。' }, { word: 'fly away', meaning: '飞走。' }],
      meaning: '有 13 只鸟，飞走了 5 只，还剩几只？', answer: '8',
    };
    expect(buildOpening(badSum).text).toContain('fly away 飞走。');
    expect(buildOpening(badSum).text).not.toMatch(/2\+3=6|。。/);
    expect(buildOpening({ ...badSum, keywords: [{ word: 'left', meaning: badSum.meaning }] }).text).not.toContain(badSum.meaning);
    const out20 = buildOpening({ ...base, keywords: Array.from({ length: 20 }, (_, i) => ({ word: `w${i}`, meaning: `词${i}` })) });
    expect([out20.text.includes('w0 词0'), out20.text.includes('w19 词19'), out20.text.includes('答案是')]).toEqual([true, true, false]);
  });
});
