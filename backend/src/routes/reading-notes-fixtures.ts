// Shared notes and turn-kind tables for reading-notes.test.ts (T128).
export const make = { subject: 'math', state: 'learned', topic: '凑十法', note: '先凑成十再相加', pitfalls: '别忘剩下的' };
export const clock = { subject: 'math', state: 'learned', topic: '认识钟表', note: '短针是时针', pitfalls: '' };
export const beVerb = { subject: 'english', state: 'learned', topic: 'am is are', note: 'I am, he is', pitfalls: '' };
const family = { subject: 'english', state: 'learned', topic: 'family words', note: 'father sister brother', pitfalls: '' };
export const bushi = { subject: 'chinese', state: 'learned', topic: '木字旁', note: '和树木有关', pitfalls: '' };
const pinyin = { subject: 'chinese', state: 'learned', topic: '声调标调', note: '有 a 找 a', pitfalls: '' };
export const ALL = [make, clock, beVerb, family, bushi, pinyin];

export const MATH_CN = { subject: 'math', questions: [
  { label: '1', kind: 'other', sentence: '8 + 5 = ___', meaning: '八加五等于几。', prompt: '等于几？', options: [], answer: '13', check: { kind: 'arith', expr: '8+5' } },
  { label: '2', kind: 'other', sentence: '现在是几点？', meaning: '看钟面读时间。', prompt: '是几点？', options: [], answer: '', check: { kind: 'none' } },
] };
const MATH_EN = { subject: 'math', questions: [
  { label: '1', kind: 'other', sentence: 'Tom has 8 cards. He gives away 2. How many remain?', meaning: '汤姆有八张卡片，送出两张。', prompt: '还剩几张？', options: [], answer: '6', check: { kind: 'arith', expr: '8-2' } },
] };
export const ENGLISH = { subject: 'english', questions: [
  { label: '1', kind: 'choose', sentence: 'He ___ my brother. Match the word.', meaning: '选择合适的动词。', prompt: '选哪个？', options: ['a. am', 'b. is', 'c. are'], answer: 'b. is', check: { kind: 'none' } },
  { label: '2', kind: 'other', sentence: 'Who is your father?', meaning: '问爸爸是谁。', prompt: '说说看？', options: [], answer: '', check: { kind: 'none' } },
] };
export const CHINESE = { subject: 'chinese', questions: [
  { label: '1', kind: 'choose', sentence: '“树”是什么偏旁？', meaning: '找偏旁。', prompt: '选哪个？', options: ['木字旁', '草字头'], answer: '木字旁', check: { kind: 'none' } },
  { label: '2', kind: 'other', sentence: '给“妈”标声调。', meaning: '标出声调。', prompt: '标在哪里？', options: [], answer: '', check: { kind: 'none' } },
] };
const NO_OPT_EN = { subject: 'english', questions: [
  { label: '1', kind: 'fill', sentence: 'He ___ my brother. (am / is / are)', meaning: '填动词。', prompt: '填哪个？', options: [], answer: 'is', check: { kind: 'none' } },
] };

export const ASK_ROWS: [string, object, string, string | null, number, string[]][] = [
  ['math method cn', MATH_CN, '怎么做？', '凑十法', 1, ['凑十法']],
  ['math method en', MATH_EN, '怎么做？', '凑十法', 0, []],
  ['math confused', MATH_CN, '我没懂', '凑十法', 0, []],
  ['math read aloud', MATH_CN, '请再读一遍', '凑十法', 0, []],
  ['math right next', MATH_CN, '13', '凑十法', 0, []],
  ['math wrong', MATH_CN, '12', '凑十法', 0, []],
  ['en method', ENGLISH, '怎么做？', 'am is are', 1, ['am is are']],
  ['en confused', ENGLISH, "I don't understand", 'am is are', 1, ['am is are']],
  ['en word meaning', ENGLISH, 'brother 是什么意思', 'am is are', 0, []],
  ['en pronunciation', ENGLISH, 'brother 怎么读', 'am is are', 0, []],
  ['en read aloud', ENGLISH, '请再读一遍', 'am is are', 0, []],
  ['en confirm', ENGLISH, 'maybe b', 'am is are', 0, []],
  ['en right next', ENGLISH, 'b. is', 'am is are', 0, []],
  ['en right last', NO_OPT_EN, 'is', 'am is are', 0, []],
  ['en wrong options', ENGLISH, 'a. am', 'am is are', 1, ['am is are']],
  ['en wrong no options', NO_OPT_EN, 'am', 'am is are', 1, ['am is are']],
  ['en option readout', ENGLISH, '右边第二个选项原文是什么？', 'am is are', 0, []],
  ['zh method', CHINESE, '怎么做？', '木字旁', 1, ['木字旁']],
  ['zh confused', CHINESE, '我不明白', '木字旁', 1, ['木字旁']],
  ['zh read aloud', CHINESE, '读一遍', '木字旁', 0, []],
  ['zh right next', CHINESE, '木字旁', '木字旁', 0, []],
  ['zh wrong options', CHINESE, '草字头', '木字旁', 1, ['木字旁']],
];
