import { describe, expect, it } from 'vitest';
import { buildOpening, safeOpeningWords } from './opening';
import { checkUnderstandReply } from './reply-check';
import { asksWholeMeaning, isDontUnderstand } from './whole-meaning';
import { keepKeyWords } from './words';
import type { UnderstandItem } from './types';

const makeItem = (over: Partial<UnderstandItem>): UnderstandItem => ({
  id: 't1', n: 1, subject: 'math', sentence: '', options: [], keywords: [], parts: [], meaning: '', answer: '', ...over,
});

const birdsOpt = makeItem({
  sentence: 'There are 18 birds. 10 fly away. How many are left?',
  options: ['6', '8', '9'], meaning: '有 18 只鸟，飞走了 10 只，还剩几只？', answer: '8',
});
const sheIs = makeItem({
  subject: 'english', sentence: 'She ___ my teacher.',
  options: ['A. am', 'B. is', 'C. are'], meaning: '她是我的老师，空里填哪个词？', answer: 'B. is',
});
const seeAan = makeItem({
  subject: 'english', sentence: 'I see ___ orange.',
  options: ['a', 'an'], meaning: '我看见一个橙子。', answer: 'an',
});
const river = makeItem({
  subject: 'chinese', sentence: '“河”的偏旁是什么？',
  options: ['氵', '口', '木'], meaning: '河这个字，问它的偏旁是什么。', answer: '氵',
});
const pencilAdd = makeItem({
  sentence: '小明有 8 支铅笔，又买了 4 支，一共有几支？',
  meaning: '小明有 8 支铅笔，又买了 4 支，一共有几支？', answer: '12',
});

describe('Step 3: opening keyword filter and single checkUnderstandReply check (B5)', () => {
  it('keeps 2-digit number when answer is 2 and drops answer disclosures in opening', { meta: { guards: ['R411.21'] } }, () => {
    const tens = makeItem({
      sentence: 'What is the tens digit in the 2-digit number 25?',
      keywords: [{ word: '2-digit number', meaning: '两位数' }, { word: 'tens digit', meaning: '十位上的数字' }],
      meaning: '两位数 25 的十位数字是什么？', answer: '2',
    });
    expect(keepKeyWords({ ...tens }).map((k) => k.word)).toEqual(['2-digit number', 'tens digit']);
    expect(buildOpening(tens).text).toContain('2-digit number 两位数');
    expect(safeOpeningWords({ ...birdsOpt, options: [], keywords: [{ word: 'left', meaning: '剩下，选八吧' }] })).toEqual([{ word: 'left', meaning: '剩下' }]);
    expect(safeOpeningWords({ ...sheIs, keywords: [{ word: 'teacher', meaning: '老师，选B' }] })).toEqual([{ word: 'teacher', meaning: '老师' }]);
    expect(safeOpeningWords({ ...river, keywords: [{ word: '偏旁', meaning: '河的左边是三点水' }] })).toEqual([]);
  });
});

describe('Step 4: simpler reply checks (B1, B2, B3)', () => {
  it('refuses a number printed only as an option unless all options are named together (B1)', { meta: { guards: ['R411.22'] } }, () => {
    const refused = ['是8只。', '剩了八只。', '8只呀！', '正确选项是8。', '选中间的8。'];
    for (const r of refused) expect(checkUnderstandReply(r, birdsOpt).ok, r).toBe(false);
    expect(checkUnderstandReply('选项有 6、8 和 9，你觉得哪个对？', birdsOpt).ok).toBe(true);
  });

  it('refuses the five plain choice disclosures (B1)', { meta: { guards: ['R411.23'] } }, () => {
    expect(checkUnderstandReply('“is” goes in the blank.', sheIs).ok).toBe(false);
    expect(checkUnderstandReply('Put in is.', sheIs).ok).toBe(false);
    expect(checkUnderstandReply('这里要用的是 is。', sheIs).ok).toBe(false);
    expect(checkUnderstandReply('It needs an.', seeAan).ok).toBe(false);
    expect(checkUnderstandReply('The answer here is an.', seeAan).ok).toBe(false);
  });

  it('refuses direct verdicts and wrong Chinese addition with nouns between (B2, B3)', { meta: { guards: ['R411.24'] } }, () => {
    const verdicts = ['对的！', '对，是左右结构。', '对！', '不对。', '没错。', '错了。', '你算错啦！', '你说错啦。', '你写错了', "That's not correct.", "That's right.", "That's correct.", "That's not right."];
    for (const v of verdicts) expect(checkUnderstandReply(v, birdsOpt).ok, v).toBe(false);
    expect(checkUnderstandReply('3个苹果再加2个，一共6个。', pencilAdd).ok).toBe(false);
    expect(checkUnderstandReply('3个苹果再加2个，一共5个。', pencilAdd).ok).toBe(true);
  });
});

describe('Step 5: loosened whole-meaning and confused detection (B4)', () => {
  it('recognizes ordinary whole-meaning requests and rejects single-word asks', { meta: { guards: ['R411.25'] } }, () => {
    const yes = [
      '这整句话是什么意思', '这句话怎么说成中文', '这道题的中文是什么', '帮我翻成中文',
      'Can you translate this sentence?', 'What is the meaning of this sentence?', 'What is the whole meaning?',
    ];
    for (const s of yes) expect(asksWholeMeaning(s), `YES: ${s}`).toBe(true);
    expect(asksWholeMeaning('这道题里的fly怎么翻译')).toBe(false);
    expect(asksWholeMeaning('这道题 left 是什么意思')).toBe(false);
  });

  it('recognizes short confused messages without English words', { meta: { guards: ['R411.26'] } }, () => {
    const yes = ['我还是没听明白', '我还是不懂你说的', '我还是不懂。能再讲一遍吗？', '老师我还是不懂怎么办', '我还是不懂，能再讲一次吗', "I don’t get it"];
    for (const s of yes) expect(isDontUnderstand(s), `YES: ${s}`).toBe(true);
    expect(isDontUnderstand('不是不懂')).toBe(false);
    expect(isDontUnderstand('我不懂 digit')).toBe(false);
    expect(isDontUnderstand('我还是不明白，能不能告诉我这道题里面到底应该怎么去一步一步算出来呀')).toBe(false);
  });
});
