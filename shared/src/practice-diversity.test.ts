import { describe, expect, it } from 'vitest';
import { practiceDiversity, questionVariant, transferVariant } from './practice-diversity';

const questions = (texts: string[]) => texts.map((q_zh) => ({ q_zh, q_en: '' }));

describe('worksheet variety', () => {
  it('finds number-swapped questions even when their numbering changes', () => {
    expect(practiceDiversity(questions(['第1题 8+2=?', '第2题 7+3=?', '第3题 6+4=?', '第4题 9+1=?', '第5题 5+5=?', '第6题 4+6=?']))).toContain('同一种题干最多出现 2 次');
  });
  it('checks the English question even when Chinese helper lines differ', () => {
    const repeated = Array.from({ length: 6 }, (_, k) => ({ q_en: 'Which word means happy?', q_zh: `不同提示${k}` }));
    expect(practiceDiversity(repeated, '常用词 Sight words', 'english')).toContain('同一种题干最多出现 2 次');
  });
  it('allows practice with a result blank, a missing addend and a short story', () => {
    expect(practiceDiversity(questions(['8+2=?', '7+3=?', '8+□=12', '7+□=13', '小猫有8条鱼，又得到4条，一共有几条？', '小猫有9条鱼，又得到6条，一共有几条？']))).toEqual([]);
  });
  it('requires different 移多补少 unknowns even if the stories use different words', () => {
    const repeated = questions(['小明有10个，小红有4个，给几个两人一样多？', '小猫有12条鱼，小狗有6条鱼，拿几个后一样多？', '哥哥有14本，妹妹有8本，给几本两人同样多？', '苹果有8个，梨有4个，移几个后两边相等？', '左边有16个，右边有8个，给几个两边一样多？', '甲有18张，乙有10张，给几张两人一样多？']);
    expect(practiceDiversity(repeated, '移多补少')).toContain('移多补少至少练 3 种不同的已知条件或所求量');
  });
  it.each([
    ['小明有10个，小红有4个，给几个两人一样多？', '求移动数量'],
    ['小明给小红3个后两人一样多，原来相差多少个？', '求原来相差'],
    ['小明比小红多8个，给小红3个，现在还多几个？', '求移动后相差'],
    ['小明给小红3个后一样多，小明现在有7个，原来有几个？', '求原有数量'],
    ['小明有10个，小红有4个，给3个后每人有多少个？', '求最后数量'],
  ])('labels the unknown in %s', (question, expected) => {
    expect(transferVariant(question)).toBe(expected);
    expect(questionVariant('移多补少', question)).toBe(expected);
    expect(questionVariant('20以内的进位加法', question)).toBe('');
  });
});

it('counts the actual question being asked even when the story starts with 原来', () => {
  expect(transferVariant('小猫原来有12条鱼，小狗有6条鱼。小猫给小狗几条鱼，两边一样多？')).toBe('求移动数量');
  expect(transferVariant('哥哥原来比妹妹多10个，给她3个后现在还多几个？')).toBe('求移动后相差');
});
