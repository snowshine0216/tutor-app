// Sentences and plans a real model wrote in the second recording that the checker refused although they were right.
import { describe, expect, it } from 'vitest';
import { hasSingleOption } from './answer-leak';
import { checkClues, leaksFinalAnswer, numberStatementProblems, planProblems, repairPlan, type TeachItem, type TeachPlan, type TeachStep } from './index';

const choice = (accepted: string[], wrong?: string[]) => ({ kind: 'accepted' as const, accepted, wrong });
const calc = (expr: string, expected: number) => ({ kind: 'calc' as const, expr, expected });
const step = (question: string, check: TeachStep['check'], together: string, more: Partial<TeachStep> = {}): TeachStep =>
  ({ goal: '看线索', question, hint: question, check, hintCheck: check, together, ...more });
const plan = (steps: TeachStep[], closingQuestion = '你先看了哪里？'): TeachPlan =>
  ({ steps, noteFits: false, noteId: null, closingQuestion });
const minus: TeachItem = { id: 'm4', kind: 'math_zh', question: '12 - 4 = □', studentAnswer: '9', correctAnswer: '8', check: { kind: 'arith', expr: '12-4' } };
const ducks: TeachItem = { id: 'me3', kind: 'math_en', question: 'There are 14 ducks. 6 swim away. How many ducks are left?',
  studentAnswer: '7', correctAnswer: '8', check: { kind: 'arith', expr: '14-6' } };
const pens: TeachItem = { id: 'e3', kind: 'english', question: '___ are two pens on the box. (This / These)', options: ['This', 'These'],
  studentAnswer: 'This', correctAnswer: 'These' };

const trueLines = ['13 splits into 10 and 3.', '9 再加 1 就到 10。', '8离10还差一点，先凑成10。', '8离10还差2。', 'Two pens are more than one pen.',
  'Counting back 6 from 14 lands on 8.', '14 往回数 6 个，最后是 8。', '从 4 里拿 1 去补 9。', 'Take 1 from 4 to fill 9.', 'Take 5 from 10; 5 is left.',
  '多出的 6 块要分成两份，两份一样多。', 'After splitting 6 into 3 and 3, how many are left?', '6 拆出 3 后，10 加剩下的，一共是几？',
  '没关系，这题第一步是：8离10还差一点，先凑成10。', 'First: Two pens are more than one pen.'];
const falseLines = ['13 splits into 10 and 4.', '9 再加 2 就到 10。', '10离8还差一点，先凑成8。', '8离10还差一点，先凑成9。', '8离10还差3。', 'Two pens are more than three pens.',
  'Counting back 6 from 14 lands on 9.', '14 往回数 6 个，最后是 9。', '从 4 里拿 2 去补 9。', 'Take 2 from 4 to fill 9.', 'Take 5 from 10; 4 is left.',
  '多出的 7 块要分成两份，两份一样多。', '9 再加 1 不到 10。', '13 does not split into 10 and 3.', '13 不能分成 10 和 3。'];

describe('PLAN: sentences from a real recording', () => {
  it('PLAN: true splitting, counting and comparing sentences are accepted', { meta: { guards: ['R367.88'] } }, () => {
    expect(trueLines.filter((line) => numberStatementProblems(line).length)).toEqual([]);
  });

  it('PLAN: the same sentences with a wrong number or a denial stay refused', { meta: { guards: ['R367.89'] } }, () => {
    expect(falseLines.filter((line) => !numberStatementProblems(line).length)).toEqual([]);
  });

  it('PLAN: doing a step together may say the result of that step', { meta: { guards: ['R367.90'] } }, () => {
    const split = step('12 可以分成 10 和几？', choice(['2'], ['1', '3']), '12 可以分成 10 和 2。');
    const last = step('6 加 2 等于几？', calc('6+2', 8), '6 加 2 等于 8。');
    expect(planProblems(plan([split, last]), minus)).toEqual([]);
    expect(planProblems(plan([{ ...split, together: '12 可以分成 5 和 7。' }, last]), minus).join()).toMatch(/step 1 together: uses new numbers \(5, 7\)/);
  });

  it('PLAN: asking her to work out the last calculation is not giving the answer away', { meta: { guards: ['R367.91'] } }, () => {
    const open = ['What is 4 plus 4?', '4 和 4 合起来，是几只？', '是从 14 里拿走 6 吗？'];
    expect(open.filter((line) => leaksFinalAnswer(line, ducks))).toEqual([]);
    const given = ['4 + 4 只。', '答案是 4 + 4，是几？', '比 4 多 4 的数是几？', '4 加 4 等于 8，对吗？', '剩下 8 只，是几只？'];
    expect(given.filter((line) => !leaksFinalAnswer(line, ducks))).toEqual([]);
  });
});

describe('PLAN: code repairs what she would never hear or could hear better', () => {
  const zh = { questionZh: 'swim away 是游走，鸭子变多还是变少？', hintZh: '鸭子游走后，变多还是变少？', togetherZh: '鸭子游走后变少。', clueZh: '看 swim away。' };
  const first = step('After 14 ducks swim away, more or fewer?', choice(['变少'], ['变多']), 'The number is fewer.', { clue: 'It means leave.', ...zh });
  const last = step('14 减 6 等于几？', calc('14-6', 8), '14 减 6 等于 8。');

  it('PLAN: a maths talk keeps only the Chinese wording she hears', { meta: { guards: ['R367.92'] } }, () => {
    const [fixed] = repairPlan(plan([first, last]), ducks).steps;
    expect(fixed).toMatchObject({ question: zh.questionZh, hint: zh.hintZh, together: zh.togetherZh, clue: zh.clueZh });
    expect(Object.keys(fixed!).filter((key) => key.endsWith('Zh'))).toEqual([]);
    const english = step('Look at swim away: more or fewer?', choice(['变少'], ['变多']), '变少。');
    expect(planProblems(plan([english, last]), ducks).join()).toMatch(/step 1 question: must be in Chinese/);
  });

  it('PLAN: an unusable goal becomes the checked question because she never hears it', { meta: { guards: ['R367.93'] } }, () => {
    const secret = { ...last, goal: '答案是 8' };
    expect(repairPlan(plan([first, secret]), ducks).steps[1]!.goal).toBe(last.question);
    expect(repairPlan(plan([first, last]), ducks).steps[1]!.goal).toBe('看线索');
  });

  it('PLAN: a wrong demonstration is replaced by the checked result of its step', { meta: { guards: ['R367.94'] } }, () => {
    const item = { ...minus };
    const repaired = repairPlan(plan([step('10 减 4 等于几？', calc('10-4', 6), '10 减 4 等于 7。'), step('6 加 2 是几？', choice(['8']), '6 加 2 是 9。')]), item);
    expect(repaired.steps.map(({ together }) => together)).toEqual(['10 - 4 = 6。', '可以说“8”。']);
    expect(planProblems(repaired, item)).toEqual([]);
    const early = plan([step('12 减 4 等于几？', calc('12-4', 8), '12 减 4 等于 8。'), step('6 加 2 是几？', calc('6+2', 8), '6 加 2 等于 8。')]);
    expect(planProblems(repairPlan(early, item), item).join()).toMatch(/step 1 together: leaks/);
  });

  it('PLAN: extra translations of the key are not accepted as the last written answer', { meta: { guards: ['R367.95'] } }, () => {
    const en = (question: string, questionZh: string, check: TeachStep['check'], together: string, togetherZh: string) =>
      step(question, check, together, { questionZh, hintZh: questionZh, togetherZh });
    const count = en('Is it one pen or two pens?', '是一支还是两支笔？', choice(['two', '两'], ['one', '一']), 'There are two pens.', '有两支笔。');
    const pick = en('For two pens: This or These?', '两支笔用 This 还是 These？', choice(['These', '这些'], ['This', '这个']), 'These are two pens on the box.', '用 These。');
    const repaired = repairPlan(plan([count, pick], 'What did you look at?'), pens);
    expect(repaired.steps[1]!.check).toEqual(choice(['These'], ['This', '这个']));
    expect(planProblems(repaired, pens)).toEqual([]);
    const wrongKey = repairPlan(plan([count, { ...pick, check: choice(['This'], ['These']) }], 'What did you look at?'), pens);
    expect(planProblems(wrongKey, pens).join()).toMatch(/last step does not give the right final answer/);
  });
});

it('PLAN: a clue may use an earlier result and name the calculation, but not its result', { meta: { guards: ['R367.96'] } }, () => {
  const clued = (one: string, two: string, three: string) => checkClues(plan([
    step('12 可以分成 10 和几？', choice(['2']), '分成 10 和 2。', { clue: one }),
    step('10 减 4 等于几？', calc('10-4', 6), '10 减 4 等于 6。', { clue: two }),
    step('合起来是几？', calc('6+2', 8), '6 加 2 等于 8。', { clue: three })]), minus).problems;
  expect(clued('看看 10 和几这两个数。', '伸出手指，一个一个弯下。', '把剩下的 6 和个位连起来。')).toEqual([]);
  expect(clued('看看 12。', '从 10 里面拿走 4。', '想想 6。')).toEqual([]);
  const refused = clued('个位是 2。', '10 减 4 剩 6。', '用上 7 这个数。').join();
  expect(refused).toMatch(/step 1 clue: gives away.*step 2 clue: gives away.*step 3 clue: uses an ungrounded number/);
  expect(clued('用一个圆点。', '看 10。', '想想 6。').join()).toMatch(/step 1 clue: uses an ungrounded number/);
});

it('PLAN: sharing part of a number to make ten may be told in the question', { meta: { guards: ['R367.101'] } }, () => {
  const yes = ['4 拆出 1 给 9 凑十，4 还剩几？', '4 个圆点里分 1 个给 9，4 还剩几个？', '多出的 6 块分成两份一样多，一份比 6 少还是多？'];
  expect(yes.filter((line) => numberStatementProblems(line).length)).toEqual([]);
  const no = ['4 拆出 2 给 9 凑十，4 还剩几？', '4 个圆点里分 5 个给 5，4 还剩几个？', '4 个圆点里不分 1 个给 9，4 还剩几个？', '多出的 7 块分成两份一样多，一份比 7 少还是多？'];
  expect(no.filter((line) => !numberStatementProblems(line).length)).toEqual([]);
});

it('PLAN: both options count when a colon follows the second one', { meta: { guards: ['R367.102'] } }, () => {
  expect(['This or These: ___ are two pens?', 'This 还是 These：___ are two pens？'].filter((line) => hasSingleOption(line, pens))).toEqual([]);
  expect(hasSingleOption('Pick These: ___ are two pens?', pens)).toBe(true);
});

it('PLAN: an English number word is an answer in both languages', { meta: { guards: ['R367.103'] } }, () => {
  const en = (accepted: string[]) => ({ ...step('How many pens?', choice(accepted, ['one']), 'There are two pens.'), questionZh: '有几支笔？', hintZh: '有几支笔？', togetherZh: '有两支笔。' });
  const last = { ...step('This or These?', choice(['These'], ['This']), 'These are two pens on the box.'), questionZh: '用 This 还是 These？', hintZh: '用 This 还是 These？', togetherZh: '用 These。' };
  const problems = (accepted: string[]) => planProblems(plan([en(accepted), last], 'What did you look at?'), pens).join();
  expect(problems(['two'])).toBe('');
  expect(problems(['many'])).toMatch(/both languages/);
});
