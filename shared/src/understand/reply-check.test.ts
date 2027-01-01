import { describe, expect, it } from 'vitest';
import { checkUnderstandReply, SAFE_FALLBACK_EN, SAFE_FALLBACK_LINE, SAFE_FALLBACK_ZH, safeFallbackLine } from './reply-check';
import type { UnderstandItem } from './types';

const digitItem: UnderstandItem = {
  id: 'd1', n: 1, subject: 'math',
  sentence: 'Write a 2-digit number with 3 in the ones place and 5 in the tens place.',
  options: [], keywords: [], parts: [],
  meaning: '写一个两位数，个位是3，十位是5。',
  answer: '53',
};

const birds: UnderstandItem = {
  id: 'b1', n: 1, subject: 'math',
  sentence: 'There are 13 birds. 5 fly away. How many are left?',
  options: [], keywords: [], parts: [],
  meaning: '有 13 只鸟，飞走了 5 只，还剩几只？',
  answer: '8',
};

const choice: UnderstandItem = {
  id: 'c1', n: 1, subject: 'english',
  sentence: 'She ___ my teacher.',
  options: ['am', 'is', 'are'], keywords: [], parts: [],
  meaning: '她是我的老师，空里填哪个词？',
  answer: 'is',
};

const pet: UnderstandItem = {
  id: 'p1', n: 1, subject: 'english',
  sentence: 'Which one is a pet?',
  options: ['cat', 'apple'], keywords: [{ word: 'pet', meaning: '宠物' }], parts: [],
  meaning: '哪一个是宠物？', answer: 'cat',
};
const aan: UnderstandItem = {
  id: 'a1', n: 1, subject: 'english',
  sentence: 'I see ___ orange.',
  options: ['a', 'an'], keywords: [], parts: [],
  meaning: '我看见一个橙子。', answer: 'an',
};
const appleAan: UnderstandItem = {
  id: 'a2', n: 1, subject: 'english',
  sentence: 'She has ___ apple.',
  options: ['a', 'an'], keywords: [], parts: [],
  meaning: '她有一个苹果。', answer: 'an',
};
const radical: UnderstandItem = {
  id: 'z1', n: 1, subject: 'chinese',
  sentence: '“河”的偏旁是（ ）。',
  options: ['三点水', '口字旁', '木字旁'], keywords: [], parts: [],
  meaning: '“河”的偏旁是什么？', answer: '三点水',
};
const tone: UnderstandItem = {
  id: 'z2', n: 1, subject: 'chinese',
  sentence: '给“大”选择正确的读音。',
  options: ['dà', 'dā', 'dá'], keywords: [], parts: [],
  meaning: '选择“大”的读音。', answer: 'dà',
};

const OPTION_PASS_CASES: Array<[string, UnderstandItem, string?]> = [
  ['She 是她，is 是“是”的意思。', choice],
  ['This is a sentence about a teacher.', choice],
  ['The word teacher is 老师.', choice],
  ['am 跟 I 用，is 跟 she 用，are 跟 you 用。', choice],
  ['It should be a word that goes with she.', choice],
  ['选项有 am、is 和 are，你想选哪个？', choice],
  ['Should you pick am, is, or are?', choice],
  ['Here is a word: teacher means 老师。', choice],
  ['This is an example of a fruit word.', aan],
  ['orange 是橙子。', aan],
  ['apple 就是苹果。', appleAan],
  ['An apple is a fruit.', appleAan],
  ['cat 是猫。', pet, 'cat 是什么意思'],
  ['cat is a small animal.', pet, 'what does cat mean'],
  ['三点水和水有关。', radical, '三点水是什么意思'],
  ['选项有三点水、口字旁、木字旁，你想选哪个？', radical],
  ['选项有 dà、dā 和 dá，你来读一读。', tone],
];

const OPTION_REFUSE_CASES: Array<[string, UnderstandItem, string?]> = [
  ['选 is。', choice],
  ['填 is。', choice],
  ['空里放 is。', choice],
  ['用 is 就可以啦。', choice],
  ['It should be is.', choice],
  ['Try is!', choice],
  ['She 后面要用 is。', choice],
  ['she 要跟 is 一起用。', choice],
  ['这里应该是 is。', choice],
  ['答案是 is。', choice],
  ['答案：is', choice],
  ['choose is', choice],
  ['pick is here', choice],
  ['the answer is is', choice],
  ['You should use is here.', choice],
  ['She is my teacher.', choice],
  ['I see an orange.', aan],
  ['用 an。', appleAan],
  ['She has an apple.', appleAan],
  ['cat 是宠物。', pet, 'cat 是什么意思'],
  ['cat is a pet.', pet, 'cat 是什么意思'],
  ['cat 是猫。', pet],
  ['应该选三点水。', radical],
  ['“河”的偏旁是三点水。', radical],
  ['填 dà 就对了。', tone],
];

describe('checkUnderstandReply (SAFE)', () => {
  it('allows ordinary explanations from the spec including right sums and printed numbers', () => {
    expect(checkUnderstandReply('digit 就是数字，比如 23 里有 2 和 3 两个数字。', digitItem)).toEqual({ ok: true });
    expect(checkUnderstandReply('写一个两位数，个位是3，十位是5。', digitItem)).toEqual({ ok: true });
    expect(checkUnderstandReply('写一个两位数，个位是3，十位是5。', { ...digitItem, answer: '3' })).toEqual({ ok: true });
    expect(checkUnderstandReply('digit 就是数字，比如 23 里有 2 和 3 两个数字。', { ...digitItem, answer: '3' })).toEqual({ ok: true });
    expect(checkUnderstandReply('比如 2 + 3 = 5，这就是把两个数合起来。', birds)).toEqual({ ok: true });
    expect(checkUnderstandReply('选项有 am、is 和 are，你想选哪个？', choice)).toEqual({ ok: true });
  });

  it('rejects a wrong sum, the final answer, scolding, or a verdict about her answer', () => {
    expect(checkUnderstandReply('2 + 3 = 6 哦。', birds).ok).toBe(false);
    expect(checkUnderstandReply('答案是 8。', birds).ok).toBe(false);
    expect(checkUnderstandReply('13 - 5 = 8，所以是 8。', birds).ok).toBe(false);
    expect(checkUnderstandReply('还剩 8 只鸟。', birds).ok).toBe(false);
    expect(checkUnderstandReply('你太笨了。', birds).ok).toBe(false);
    expect(checkUnderstandReply('你答对了！', birds).ok).toBe(false);
    expect(checkUnderstandReply('你答错了。', birds).ok).toBe(false);
    expect(checkUnderstandReply('应该选 is。', choice).ok).toBe(false);
    expect(checkUnderstandReply('答案是 53。', digitItem).ok).toBe(false);
    expect(checkUnderstandReply('写 53 就对了。', digitItem).ok).toBe(false);
    expect(checkUnderstandReply('', birds).ok).toBe(false);
    expect(SAFE_FALLBACK_LINE).toBe('答案你来算，我陪你。先告诉我你算到哪一步了。');
  });

  it('allows naming the printed option question without picking one', () => {
    expect(checkUnderstandReply('这里问的是 am、is、are 里填哪一个。', choice)).toEqual({ ok: true });
    expect(checkUnderstandReply('问正确的读音是哪个。', { ...choice, sentence: '给“大”选择正确的读音。', options: ['dà', 'dā'], answer: 'dà' })).toEqual({ ok: true });
    expect(checkUnderstandReply('问这个说法对不对。', { ...choice, sentence: '“明”字是左右结构。对吗？', options: [], answer: '对' })).toEqual({ ok: true });
  });

  it('handles option answers in running text, explicit picks, and asked word meanings (F2)', () => {
    for (const [reply, item, childMsg] of OPTION_PASS_CASES) {
      expect(checkUnderstandReply(reply, item, childMsg), `PASS: ${reply}`).toEqual({ ok: true });
    }
    for (const [reply, item, childMsg] of OPTION_REFUSE_CASES) {
      expect(checkUnderstandReply(reply, item, childMsg).ok, `REFUSE: ${reply}`).toBe(false);
    }
  });

  it('allows repeating a number printed as an English or Chinese word in the question (F3)', () => {
    const handsEn: UnderstandItem = {
      id: 'h1', n: 1, subject: 'math',
      sentence: 'I have two hands. How many hands do I have?',
      options: [], keywords: [{ word: 'two', meaning: '二' }], parts: [],
      meaning: '我有两只手。我有几只手？', answer: '2',
    };
    const handsZh: UnderstandItem = {
      id: 'h2', n: 1, subject: 'math',
      sentence: '我有两只手。我有几只手？',
      options: [], keywords: [], parts: [],
      meaning: '我有两只手。我有几只手？', answer: '2',
    };
    expect(checkUnderstandReply('two 就是二，两只手的两。', handsEn)).toEqual({ ok: true });
    expect(checkUnderstandReply('两就是 2 的意思。', handsZh)).toEqual({ ok: true });
    expect(checkUnderstandReply('答案是 2。', handsEn).ok).toBe(false);
  });

  it('refuses judgements even when 正确 is printed in the question and returns subject fallback lines', () => {
    expect(checkUnderstandReply('你的答案完全正确！', tone)).toEqual({ ok: false, reason: '不能判断对错' });
    expect(checkUnderstandReply('没错！', birds)).toEqual({ ok: false, reason: '不能判断对错' });
    expect(checkUnderstandReply('You are right!', choice)).toEqual({ ok: false, reason: '不能判断对错' });
    expect(checkUnderstandReply('Which word sounds correct to you?', choice)).toEqual({ ok: true });
    expect(checkUnderstandReply('别怕算错了，我们可以慢慢试。', birds)).toEqual({ ok: true });
    expect(checkUnderstandReply('对了，你还记得比是什么意思吗？', birds)).toEqual({ ok: true });
    expect(safeFallbackLine({ subject: 'math' })).toBe(SAFE_FALLBACK_LINE);
    expect(safeFallbackLine({ subject: 'chinese' })).toBe(SAFE_FALLBACK_ZH);
    expect(safeFallbackLine({ subject: 'english' })).toBe(SAFE_FALLBACK_EN);
  });
});
