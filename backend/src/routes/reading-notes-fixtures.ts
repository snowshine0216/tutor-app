// Shared notes fixtures for reading-notes.test.ts and explain-prompt-review.test.ts (T128).
export const make = { subject: 'math', state: 'learned', topic: '凑十法', note: '先凑成十再相加', pitfalls: '别忘剩下的' };
const clock = { subject: 'math', state: 'learned', topic: '认识钟表', note: '短针是时针', pitfalls: '' };
const beVerb = { subject: 'english', state: 'learned', topic: 'am is are', note: 'I am, he is', pitfalls: '' };
const family = { subject: 'english', state: 'learned', topic: 'family words', note: 'father sister brother', pitfalls: '' };
const bushi = { subject: 'chinese', state: 'learned', topic: '木字旁', note: '和树木有关', pitfalls: '' };
const pinyin = { subject: 'chinese', state: 'learned', topic: '声调标调', note: '有 a 找 a', pitfalls: '' };
export const ALL = [make, clock, beVerb, family, bushi, pinyin];

export const MATH_CN = { subject: 'math', questions: [
  { label: '1', kind: 'other', sentence: '8 + 5 = ___', meaning: '八加五等于几。', prompt: '等于几？', options: [], answer: '13', check: { kind: 'arith', expr: '8+5' } },
  { label: '2', kind: 'other', sentence: '现在是几点？', meaning: '看钟面读时间。', prompt: '是几点？', options: [], answer: '', check: { kind: 'none' } },
] };
export const ENGLISH = { subject: 'english', questions: [
  { label: '1', kind: 'choose', sentence: 'He ___ my brother. Match the word.', meaning: '选择合适的动词。', prompt: '选哪个？', options: ['a. am', 'b. is', 'c. are'], answer: 'b. is', check: { kind: 'none' } },
  { label: '2', kind: 'other', sentence: 'Who is your father?', meaning: '问爸爸是谁。', prompt: '说说看？', options: [], answer: '', check: { kind: 'none' } },
] };
