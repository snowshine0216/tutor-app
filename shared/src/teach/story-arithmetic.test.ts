import { expect, it } from 'vitest';
import { checkClues, leaksFinalAnswer, numberStatementProblems, planProblems, type TeachItem, type TeachPlan, type TeachStep } from './index';
import { givesStepAnswer } from './step-answer';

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

const said = (line: string, given: readonly number[] = []) => numberStatementProblems(line, given);
const everydayTrue: Array<[string, number[]?]> = [
  ['树上有 13 只鸟，飞走了 5 只。', [13, 5]], ['小明有 13 个苹果，给了小红 5 个。', [13, 5]],
  ['There are 13 birds and 5 fly away.'], ['一共有 13 只，飞走 5 只，还剩几只？'],
  ['13 里面有 1 个十和 3 个一。'], ['十位上是 1，个位上是 3。'], ['3 个十是 30。'],
  ['12 比 9 大 3。'], ['比 8 多 3 的数是 11。'], ['一共有 9 个，左边 4 个，右边有 5 个。'],
  ['钟面上分针指着 6，就是 30 分。'], ['妈妈 5 点到家，现在是 3 点。'],
  ['树上有十三只鸟，飞走了五只。', [13, 5]], ['There are 14 ducks and 6 swim away.'],
  ['一共有 8 个，左边 3 个，右边有 5 个。'], ['15 比 9 大 6。'], ['比 7 多 2 的数是 9。'],
  ['24 里面有 2 个十和 4 个一。'], ['4 个十是 40。'], ['现在是 4 点半。'], ["It is 3 o'clock."],
  ['盒子里有 10 支铅笔，拿走了 2 支。', [10, 2]], ['十二比九大三。'], ['比八多三的数是十一。'],
];
const everydayFalse: Array<[string, number[]?]> = [
  ['13 只鸟飞走 5 只，有 18 只', [18]], ['13 只鸟飞走 5 只，还有 13 只', [13]],
  ['13 里面有 1 个十和 4 个一。'], ['3 个十是 40。'], ['12 比 9 大 4。'],
  ['比 8 多 3 的数是 12。'], ['一共有 9 个，左边 4 个，右边有 6 个。'],
  ['树上有 13 只鸟，飞走了 5 只，还有 9 只。', [13, 5]], ['There are 13 birds, 5 fly away, 9 are left.'],
  ['一共有 8 个，左边 3 个，右边有 4 个。'], ['15 比 9 大 5。'], ['比 7 多 2 的数是 10。'],
  ['24 里面有 2 个十和 5 个一。'], ['4 个十是 30。'], ['十三里面有一个十和四个一。'],
  ['十二比九大四。'], ['Five more than 3 is 9.'], ['8 apples and 5 more makes 12.'],
  ['左边 6 个，右边 3 个，一共 8 个。'], ['13 的十位上是 1，个位上是 4。'],
];

it('PLAN: everyday true number sentences pass, and the matching false ones stay refused', { meta: { guards: ['R367.134'] } }, () => {
  expect(everydayTrue.length).toBeGreaterThanOrEqual(22);
  expect(everydayFalse.length).toBeGreaterThanOrEqual(18);
  expect(everydayTrue.filter(([line, given]) => said(line, given).length)).toEqual([]);
  expect(everydayFalse.filter(([line, given]) => !said(line, given).length)).toEqual([]);
});

it('PLAN: an action quantity must come from the givens and the remainder must be calculated', { meta: { guards: ['R367.139'] } }, () => {
  const given = [13, 5];
  const allowed = ['题目里飞走的是5只，我们看5。', '拿走的是 5 个。', '吃掉的有五个。', '游走的是 5 只。', '剩下的是 8 只。'];
  const blocked = ['飞走的是 6 只。', '飞走的是 8 只。', '飞走的有 6 只，我们看 5。', '剩下的是 5 只。'];
  expect(allowed.filter((line) => said(line, given).length)).toEqual([]);
  expect(blocked.filter((line) => !said(line, given).length)).toEqual([]);
});

const moreItem: TeachItem = { id: 'stars', kind: 'math_en', question: 'Sam has 9 stars. He gets 4 more. How many stars in all?',
  studentAnswer: '12', correctAnswer: '13', check: { kind: 'arith', expr: '9+4' } };
const moreStep: TeachStep = { goal: '读词', question: 'gets 4 more 是星星变多还是变少？', check: { kind: 'accepted', accepted: ['变多'], wrong: ['变少'] },
  hint: '又得到 4 颗，是变多还是变少？', together: '星星变多。' };
const cupItem: TeachItem = { id: 'cup', kind: 'english', question: 'She ___ a red cup. (has / have)', options: ['has', 'have'],
  studentAnswer: 'have', correctAnswer: 'has' };
const cupStep: TeachStep = { goal: 'pick', question: 'Use has or have?', questionZh: '用 has 还是 have？',
  check: { kind: 'accepted', accepted: ['has'], wrong: ['have'] }, hint: 'She uses has or have?', hintZh: '她用 has 还是 have？',
  together: 'We use has.', togetherZh: '我们用 has。' };
const cluePlan = (step: TeachStep, clue: string, last: TeachStep): TeachPlan =>
  ({ noteFits: false, noteId: null, steps: [{ ...step, clue }, last], closingQuestion: '你先看了哪里？' });
const lastMore: TeachStep = { goal: '加', question: '9 加 4 等于几？', check: { kind: 'calc', expr: '9+4', expected: 13 }, hint: '9 再数 4 个是几？', together: '9 加 4 等于 13。', clue: '把它们合起来。' };
const lastHas: TeachStep = { ...cupStep, question: 'She ___ a red cup. has or have?', questionZh: '空里用 has 还是 have？', clue: 'Look at She.', clueZh: '看看 She。' };

it('PLAN: a clue that only points at a printed word is not the step answer', { meta: { guards: ['R367.135'] } }, () => {
  const allowed = ['看看题里的 more 这个词。', '看 more 这个词。', '看看 more 这个词。'];
  expect(allowed.filter((clue) => checkClues(cluePlan(moreStep, clue, lastMore), moreItem).problems.length)).toEqual([]);
  expect(checkClues(cluePlan(moreStep, "Look at the word 'more' in the question.", lastMore), moreItem).problems).toEqual([]);
  expect(givesStepAnswer('看看 fall down 这个词。', moreStep, { ...moreItem, question: 'Tom has 9 cups. 3 fall down. How many cups are left?' })).toBe(false);
  const refused = ['more 就是变多。', 'more means more pears.'];
  expect(refused.filter((clue) => !givesStepAnswer(clue, moreStep, moreItem))).toEqual([]);
  expect(givesStepAnswer('看看 has 这个词。', cupStep, cupItem)).toBe(true);
  expect(checkClues(cluePlan(cupStep, '看看 has 这个词。', lastHas), cupItem).problems.join()).toMatch(/clue/);
});

const linItem: TeachItem = { id: 'lin', kind: 'chinese', question: '“林”是什么结构？', options: ['左右结构', '上下结构'],
  studentAnswer: '上下结构', correctAnswer: '左右结构' };
const linStep: TeachStep = { goal: '找木', question: '“林”里能找到一个“木”吗？', check: { kind: 'accepted', accepted: ['有'], wrong: ['没有'] },
  hint: '看看字的左边和右边，有“木”吗？', together: '“林”里有“木”。' };

it('PLAN: a question form inside a statement is not the step answer', { meta: { guards: ['R367.136'] } }, () => {
  expect(givesStepAnswer('老师是在问，“林”里有没有“木”。', linStep, linItem)).toBe(false);
  expect(givesStepAnswer('“林”里有“木”。', linStep, linItem)).toBe(true);
  expect(['是不是', '能不能', '够不够', '对不对', '要不要'].every((form) =>
    !givesStepAnswer(`题目在问${form}。`, { ...linStep, check: { kind: 'accepted', accepted: [form[0]!], wrong: ['不'] } }, linItem))).toBe(true);
});

it('PLAN: an open question form may repeat the step without stating its answer', { meta: { guards: ['R367.140'] } }, () => {
  const allowed = ['喵老师再说一遍：林里有几个木。', '林里有多少个木。', '林里有什么。'];
  const blocked = ['林里有两个木。', '有的。', '是的，有。', '林里有几个木，林里有两个木。'];
  expect(allowed.filter((line) => givesStepAnswer(line, linStep, linItem))).toEqual([]);
  expect(blocked.filter((line) => !givesStepAnswer(line, linStep, linItem))).toEqual([]);
  const isStep: TeachStep = { ...linStep, check: { kind: 'accepted', accepted: ['是'], wrong: ['不是'] } };
  const questions = ['是几', '是多少', '是什么', '是哪一个'];
  expect(questions.filter((form) => givesStepAnswer(`题目问${form}。`, isStep, linItem))).toEqual([]);
  expect(givesStepAnswer('是的。', isStep, linItem)).toBe(true);
});
