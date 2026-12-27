import { describe, expect, it } from 'vitest';
import {
  chineseContentIssues, englishTaskType, englishTaskTypes, parseRequirementSpec, practiceDiversity, questionVariant, requirementIssues, transferVariant,
} from './practice-diversity';

const questions = (texts: string[]) => texts.map((q_zh) => ({ q_zh, q_en: '' }));

describe('worksheet variety', () => {
  it('finds number-swapped questions even when their numbering changes', () => {
    expect(practiceDiversity(questions(['第1题 8+2=?', '第2题 7+3=?', '第3题 6+4=?', '第4题 9+1=?', '第5题 5+5=?', '第6题 4+6=?']))).toContain('同一种题干最多出现 2 次');
  });
  it('checks the English question even when Chinese helper lines differ', () => {
    const repeated = Array.from({ length: 6 }, (_, k) => ({ q_en: 'Which word means happy?', q_zh: `不同提示${k}` }));
    expect(practiceDiversity(repeated, '常用词 Sight words', 'english')).toContain('同一种题干最多出现 2 次');
  });
  it('R94: catches repeated English missing-letter templates even when emojis and words differ', { meta: { guards: ['R94.1'] } }, () => {
    const repeated = [
      { q_en: 'Look at the picture 🥟. Choose the missing letter: d __ mplings', q_zh: '', choices: ['u', 'a', 'o'] },
      { q_en: 'Look at the picture 🚗. Choose the missing letter: c __ r', q_zh: '', choices: ['a', 'e', 'o'] },
      { q_en: 'Look at the picture 🍞. Choose the missing letter: br __ ad', q_zh: '', choices: ['e', 'a', 'i'] },
      { q_en: 'Look at the picture 🤖. Choose the missing letter: r __ bot', q_zh: '', choices: ['o', 'a', 'u'] },
    ];
    const findings = practiceDiversity(repeated, 'Food', 'english');
    expect(findings.length).toBeGreaterThan(0);
    expect(findings.some((f) => /同一种题干|template|repeat/i.test(f))).toBe(true);
    expect(findings.some((f) => /without options|open-ended|无选项/i.test(f))).toBe(true);
  });
  it('R94: classifies English fill-blank, dialogue, reading, and spelling tasks', () => {
    expect(englishTaskType({ q_en: 'Fill in the blank: I eat ___ for breakfast.', q_zh: '' })).toBe('fill-blank');
    expect(englishTaskType({ q_en: 'I have a red ___. I sit in it and drive it on the road.', q_zh: '' })).toBe('fill-blank');
    expect(englishTaskType({ q_en: 'A: Where are you from?\nB: I am from ___.', q_zh: '' })).toBe('dialogue');
    expect(englishTaskType({ q_en: 'Tom has a red car. He likes to play with his robot.\nWhat color is Tom\'s car?', q_zh: '' })).toBe('reading');
    expect(englishTaskType({ q_en: 'Write the missing letter: d __ mplings', q_zh: '' })).toBe('spelling');
  });
  it('R94: flags Chinese characters on English worksheets and when requirements forbid Chinese', { meta: { guards: ['R94.2'] } }, () => {
    const withChinese = [
      { q_en: 'Look at the picture 🥟. Choose the missing letter: d __ mplings (饺子)', q_zh: '看图片选字母', choices: ['u', 'a', 'o'], answer: 'u', hint_en: '想想饺子怎么拼' },
    ];
    expect(chineseContentIssues(withChinese, 'english')).not.toEqual([]);
    expect(chineseContentIssues([{ q_en: 'Write the missing letter: c _ r', q_zh: '', choices: [], answer: 'a', hint_en: 'Think of the vowel sound.' }], 'english')).toEqual([]);
    expect(chineseContentIssues([{ q_en: '', q_zh: '小猫有8条鱼，一共有几条？', choices: [], answer: '13' }], 'math', 'no more Chinese in the worksheet')).not.toEqual([]);
  });
  it('R94: parses and enforces custom requirements for no-options and requested question types', { meta: { guards: ['R94.3'] } }, () => {
    const req = '1. no more Chinese in the worksheet 2. Diversify the questions, to include 1) filling blanks - with or without options provided 2) dialogue - without or without options provided 3) Reading 4) spelling';
    const spec = parseRequirementSpec(req);
    expect(spec.noChinese).toBe(true);
    expect(spec.optionsMode).toBe('mixed');
    expect(spec.requestedTypes).toEqual(expect.arrayContaining(['fill-blank', 'dialogue', 'reading', 'spelling']));

    const allChoices = [
      { q_en: 'Fill in the blank: I like ___.', q_zh: '', choices: ['bread', 'car', 'doll'], answer: 'bread' },
      { q_en: 'A: What is this?\nB: It is a ___.', q_zh: '', choices: ['car', 'bread', 'orange'], answer: 'car' },
      { q_en: 'Amy has an orange. She eats it at school.\nWhat does Amy eat?', q_zh: '', choices: ['an orange', 'a car', 'a doll'], answer: 'an orange' },
      { q_en: 'Choose the missing letter: c __ r', q_zh: '', choices: ['a', 'e', 'o'], answer: 'a' },
    ];
    expect(requirementIssues(allChoices, req, 'english').some((f) => /without options|choices: \[\]|无选项/i.test(f))).toBe(true);

    const diverseMixed = [
      { q_en: 'Fill in the blank: I like to eat ___ for lunch.', q_zh: '', choices: [], answer: 'salad' },
      { q_en: 'A: What do you want?\nB: I want some ___.', q_zh: '', choices: ['bread', 'car', 'doll'], answer: 'bread' },
      { q_en: 'Amy has an orange. She eats it at school.\nWhat does Amy eat?', q_zh: '', choices: [], answer: 'orange' },
      { q_en: 'Spell the word for 🚗: c __ r', q_zh: '', choices: [], answer: 'a' },
    ];
    expect(requirementIssues(diverseMixed, req, 'english')).toEqual([]);
  });
  it('allows practice with a result blank, a missing addend and a short story', () => {
    expect(practiceDiversity(questions(['8+2=?', '7+3=?', '8+□=12', '7+□=13', '小猫有8条鱼，又得到4条，一共有几条？', '小猫有9条鱼，又得到6条，一共有几条？']))).toEqual([]);
  });
  it('requires different 移多补少 unknowns even if the stories use different words', { meta: { guards: ['R42.1'] } }, () => {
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

it('R360: reports every English task form an item really has without conflating plain dialogue or spelling', { meta: { guards: ['R360.1'] } }, () => {
  expect(englishTaskTypes({ q_en: 'A: Where ___ you live?\nB: I live in China.', q_zh: '' })).toEqual(['dialogue', 'fill-blank']);
  expect(englishTaskTypes({
    q_en: 'Ben has a cut on his hand. Lily puts a bandage on his hand. Ben says, "Thank you."\nWhat does Lily put on Ben\'s hand?',
    q_zh: '',
  })).toEqual(['dialogue', 'reading']);
  expect(englishTaskTypes({ q_en: 'A: When do you eat lunch?\nB: I eat it at noon.', q_zh: '' })).toEqual(['dialogue']);
  expect(englishTaskTypes({ q_en: 'Write the missing letter: h __ me', q_zh: '' })).toEqual(['spelling']);
});

it('R360: skips requested type enforcement per batch and enforces it across the whole sheet', { meta: { guards: ['R360.2'] } }, () => {
  const req = 'English only; include fill in the blank, dialogue, reading, spelling';
  const noFillBlank = [
    { q_en: 'A: When do you eat lunch?\nB: I eat it at noon.', q_zh: '', choices: [] },
    { q_en: 'Ben has a cut on his hand. Lily puts a bandage on his hand.\nWhat does Lily use?', q_zh: '', choices: [] },
    { q_en: 'Write the missing letter: h __ me', q_zh: '', choices: [] },
    { q_en: 'A: Do you like milk?\nB: Yes, I do.', q_zh: '', choices: ['Yes, I do.', 'No, thanks.'] },
  ];
  expect(requirementIssues(noFillBlank, req, 'english', { batch: true })).toEqual([]);
  expect(requirementIssues(noFillBlank, req, 'english', { batch: false })).toEqual([
    'Missing requested question types: fill-blank',
  ]);
});
