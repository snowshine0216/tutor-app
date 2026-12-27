import { expect, it } from 'vitest';
import { leaksFinalAnswer, numberStatementProblems, planProblems, type TeachItem, type TeachPlan } from './index';

const refused = (line: string) => numberStatementProblems(line).length > 0;
const accepted = (line: string) => numberStatementProblems(line).length === 0;

const trueLines = [
  '看拆出的 2 能不能把 8 凑满十。',
  '10 再加上 6 剩下的 3，是几？',
  'Take 3 from 6 to make 7 into 10.',
  '从 6 里拿 3 给 7，7 就凑成 10。',
  '9 再添 1 个就凑满 10。',
  '从 4 里拿出 1 个和 9 凑十，4 还剩几个？',
  '4 拿出 1 后还剩 3。',
  '我们摆14个圆点，游走6只就移走6个圆点。',
  '从 13 里拿走 8，还有 5 个。',
  '13 只鸟飞走 5 只，还有 8 只。',
  '8 个再来 5 个，有 13 个。',
  'Take 4 from 9; 5 is left.',
  '3 more come to 6, that makes 9.',
  'Give 2 from 5 to 8, 8 makes 10.',
  '7 plus 2 makes 9.',
  '从 10 里去掉 3，留下 7。',
  '8 加 3 是 11，不是 10。',
];

const falseLines = [
  '从 13 里拿走 8，还有 6 个',
  '13 只鸟飞走 5 只，还有 9 只',
  '13 只鸟飞走 5 只，有 18 只',
  '8 个再来 5 个，有 14 个',
  '4 拿出 1 后还剩 2',
  '从 6 里拿 3 给 7，7 就凑成 11',
  '从 13 里拿走 8，留下 6 个。',
  '从 13 里拿走 8，现在有 6 个。',
  '9 再添 1 个就凑满 11。',
  'Take 3 from 6 to make 7 into 11.',
  'Take 4 from 9; 4 is left.',
  '3 more come to 6, that makes 8.',
  'Give 2 from 5 to 8, 8 makes 9.',
  '7 plus 2 makes 8.',
  '从 10 里去掉 3，留下 6。',
  '5 和 3 合起来是 9。',
  '8 加 3 是 10，不是 11。',
];

it('PLAN: story arithmetic is checked, and true recorded lesson lines pass', { meta: { guards: ['R367.122'] } }, () => {
  expect(trueLines.length).toBeGreaterThanOrEqual(15);
  expect(falseLines.length).toBeGreaterThanOrEqual(15);
  expect(trueLines.filter((line) => !accepted(line))).toEqual([]);
  expect(falseLines.filter((line) => !refused(line))).toEqual([]);
  expect(accepted('先看 8 和 5。')).toBe(true);
});

const di: TeachItem = { id: 'c2', kind: 'chinese', question: '弟弟（dī / dì），选正确的拼音。', options: ['dī', 'dì'], studentAnswer: 'dī', correctAnswer: 'dì' };
const hasItem: TeachItem = { id: 'e-has', kind: 'english', question: 'She ___ a cup. (has / have)', options: ['has', 'have'], studentAnswer: 'have', correctAnswer: 'has' };
const isItem: TeachItem = { id: 'e-is', kind: 'english', question: 'Tom ___ happy. (is / are)', options: ['is', 'are'], studentAnswer: 'are', correctAnswer: 'is' };

it('PLAN: an affirm-and-deny line chooses for her on a two-option item', { meta: { guards: ['R367.123'] } }, () => {
  expect(leaksFinalAnswer('弟弟的声调小帽子是斜着的，不是平平的。', di)).toBe(true);
  expect(leaksFinalAnswer('是斜着的，不是平平的。', { id: 'c-heng', kind: 'chinese', question: '横是平平的还是斜着的？', options: ['平平的', '斜着的'], studentAnswer: '斜着的', correctAnswer: '平平的' })).toBe(true);
  expect(leaksFinalAnswer('is is for one, not are.', isItem)).toBe(true);
  expect(leaksFinalAnswer('不是平平的，是斜着的。', di)).toBe(true);
  expect(leaksFinalAnswer('It is has, not have.', hasItem)).toBe(true);
});

it('PLAN: naming both options is safe only when they are offered as a choice', { meta: { guards: ['R367.124'] } }, () => {
  expect(leaksFinalAnswer('You chose “have”. Who has the cup?', hasItem, 'have')).toBe(true);
  expect(leaksFinalAnswer('You chose “have”. Use has or have?', hasItem, 'have')).toBe(false);
  expect(leaksFinalAnswer('用 has 还是 have？', hasItem)).toBe(false);
  expect(leaksFinalAnswer('has / have', hasItem)).toBe(false);
  expect(leaksFinalAnswer('Use has or have?', hasItem)).toBe(false);
});

it('PLAN: recorded closing, tone and character lines are not leaks', { meta: { guards: ['R367.125'] } }, () => {
  expect(leaksFinalAnswer('How did you find how many people Tom is?', isItem)).toBe(false);
  expect(leaksFinalAnswer('读“弟弟”时，第二个“弟”的声音是平的还是往下的？', di)).toBe(false);
  expect(leaksFinalAnswer('第四声的声音是平的还是往下的？', di)).toBe(false);
  expect(leaksFinalAnswer('听听第二个“弟”的声音走向。', di)).toBe(false);
  expect(leaksFinalAnswer('“弟弟”的第二个“弟”声音往下落。', di)).toBe(false);
  const plan: TeachPlan = {
    noteFits: false, noteId: null, closingQuestion: 'How did you find how many people Tom is?',
    steps: [
      { goal: 'count', question: 'Is Tom one person or many?', questionZh: 'Tom 是一个人还是很多人？', check: { kind: 'accepted', accepted: ['one'], wrong: ['many'] },
        hint: 'One boy or many?', hintZh: '一个男孩还是很多？', hintCheck: { kind: 'accepted', accepted: ['one'], wrong: ['many'] }, together: 'Tom is one person.', togetherZh: 'Tom 是一个人。' },
      { goal: 'pick', question: 'Use is or are?', questionZh: '用 is 还是 are？', check: { kind: 'accepted', accepted: ['is'], wrong: ['are'] },
        hint: 'One uses is or are?', hintZh: '一个人用 is 还是 are？', hintCheck: { kind: 'accepted', accepted: ['is'], wrong: ['are'] }, together: 'We use is.', togetherZh: '我们用 is。' },
    ],
  };
  expect(planProblems(plan, isItem).filter((problem) => problem.includes('closingQuestion'))).toEqual([]);
});
