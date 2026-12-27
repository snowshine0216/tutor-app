import { expect, it } from 'vitest';
import { checkSpokenLine, leaksFinalAnswer, numberStatementProblems, scoldsChild, startTalk, statementProblems, stepTalk,
  type TeachItem, type TeachPlan, type TeachStep } from './index';

const math: TeachItem = { id: 'm1', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5', check: { kind: 'arith', expr: '13-8' } };
const eight: TeachItem = { id: 'm16', kind: 'math_zh', question: '16 - 8 = □', studentAnswer: '9', correctAnswer: '8', check: { kind: 'arith', expr: '16-8' } };
const hasItem: TeachItem = { id: 'e-has', kind: 'english', question: 'She ___ a cup. (has / have)', options: ['has', 'have'], studentAnswer: 'have', correctAnswer: 'has' };
const isItem: TeachItem = { id: 'e-is', kind: 'english', question: 'Tom ___ happy. (is / are)', options: ['is', 'are'], studentAnswer: 'are', correctAnswer: 'is' };
const frogs: TeachItem = { id: 'e-frog', kind: 'english', question: 'I see three ___. (frog / frogs)', options: ['frog', 'frogs'], studentAnswer: 'frog', correctAnswer: 'frogs' };
const stroke: TeachItem = { id: 'c-heng', kind: 'chinese', question: '横是平平的还是斜着的？', options: ['平平的', '斜着的'], studentAnswer: '斜着的', correctAnswer: '平平的' };
const calc: TeachStep = { goal: '减', question: '从 10 里减去 8，还剩几？', check: { kind: 'calc', expr: '10-8', expected: 2 }, hint: '用手指？', together: '2。' };
const enPlan: TeachPlan = {
  noteFits: false, noteId: null,
  steps: [
    { goal: 'count', question: 'Is Tom one person or many?', questionZh: 'Tom 是一个人还是很多人？', check: { kind: 'accepted', accepted: ['one'], wrong: ['many'] }, hint: 'One boy or many?', hintZh: '一个男孩还是很多？', together: 'Tom is one person.', togetherZh: 'Tom 是一个人。' },
    { goal: 'pick', question: 'Use is or are?', questionZh: '用 is 还是 are？', check: { kind: 'accepted', accepted: ['is'], wrong: ['are'] }, hint: 'One uses is or are?', hintZh: '一个人用 is 还是 are？', together: 'We use is.', togetherZh: '我们用 is。' },
  ],
  closingQuestion: 'Which word helped you?',
};
const said = (out: ReturnType<typeof stepTalk>) => out.effects.flatMap((effect) => effect.kind === 'say' ? [effect.text] : []).join('');
const zh = /[\u3400-\u9fff]/;

it('PLAN: a story clause with two operands and a result must be a true calculation', { meta: { guards: ['R367.112'] } }, () => {
  const bad = ['从 13 里拿走 8，还有 6 个。', '13 只鸟飞走 5 只，还有 9 只。', '8 个再来 5 个，有 14 个。',
    '从 13 里拿走 8，留下 6 个。', '从 13 里拿走 8，现在有 6 个。'];
  expect(bad.filter((line) => !numberStatementProblems(line).length)).toEqual([]);
  expect(numberStatementProblems('从 13 里拿走 8，还有 5 个。')).toEqual([]);
  expect(numberStatementProblems('从 4 里拿 1 去补 9。')).toEqual([]);
});

it('PLAN: a choice line may not name, point at, or illustrate the right option', { meta: { guards: ['R367.113'] } }, () => {
  expect(leaksFinalAnswer('Has goes with she.', hasItem)).toBe(true);
  expect(leaksFinalAnswer('He has a cup.', hasItem)).toBe(true);
  expect(leaksFinalAnswer('Pick the second one.', frogs)).toBe(true);
  expect(leaksFinalAnswer('the one with s', frogs)).toBe(true);
  expect(leaksFinalAnswer('选第一个。', stroke)).toBe(true);
  expect(leaksFinalAnswer('后面那个。', stroke)).toBe(true);
  expect(leaksFinalAnswer('是斜着的，不是平平的。', stroke)).toBe(true);
  expect(leaksFinalAnswer('is is for one, not are.', isItem)).toBe(true);
  expect(leaksFinalAnswer('答案和减数一样。', eight)).toBe(true);
  expect(leaksFinalAnswer('剩下的和拿走的一样多。', eight)).toBe(true);
  expect(leaksFinalAnswer('拿走 8，留下 8。', eight)).toBe(true);
  expect(leaksFinalAnswer('Is Tom one person or many?', isItem)).toBe(false);
  expect(leaksFinalAnswer('Tom is a name. Is he one person or many?', isItem)).toBe(false);
  expect(leaksFinalAnswer('Use has or have?', hasItem)).toBe(false);
  expect(leaksFinalAnswer('弟弟的声调小帽子是斜着的，不是平平的。', { id: 'c2', kind: 'chinese', question: '弟弟（dī / dì），选正确的拼音。', options: ['dī', 'dì'], studentAnswer: 'dī', correctAnswer: 'dì' })).toBe(false);
  expect(checkSpokenLine('Has goes with she. She ___ a cup?', { item: hasItem, answerRevealed: false, noteState: 'none',
    understandingDone: true, language: 'en', childText: 'has' })).toEqual([]);
});

it('PLAN: a speaker statement may not give the current step result', { meta: { guards: ['R367.114'] } }, () => {
  expect(statementProblems('10 减 8 是 2。', { item: math, currentStep: calc, language: 'zh', understandingDone: true,
    noteState: 'none', numberSources: [calc.question, calc.hint] }, 45).join(' ')).toMatch(/step answer|step result/);
});

it('STEP: telling her she is wrong or comparing her with others is refused', { meta: { guards: ['R367.115'] } }, () => {
  for (const text of ['你错了。', '你又错了。', '错了！', '别人都会，你也会。']) expect(scoldsChild(text), text).toBe(true);
  expect(scoldsChild('没关系，我们换个小提示。')).toBe(false);
  expect(scoldsChild('慢慢想，没关系。')).toBe(false);
});

it('STEP: English early-right and recap stay English until she asks, then the step stays Chinese', { meta: { guards: ['R367.116'] } }, () => {
  const start = startTalk(isItem, enPlan);
  const early = stepTalk(start.state, { type: 'child', text: 'is' });
  expect(said(early)).toMatch(/how/i);
  expect(zh.test(said(early))).toBe(false);
  const again = stepTalk(early.state, { type: 'child', text: '嗯' });
  expect(zh.test(said(again))).toBe(false);
  const closed = stepTalk(stepTalk(start.state, { type: 'child', text: 'one' }).state, { type: 'child', text: 'is' });
  expect(zh.test(said(closed))).toBe(false);
  const switched = stepTalk(start.state, { type: 'child', text: '听不懂' });
  const third = ['many', 'many', 'many'].reduce((state, text) => stepTalk(state, { type: 'child', text }).state, switched.state);
  const together = stepTalk(['many', 'many'].reduce((state, text) => stepTalk(state, { type: 'child', text }).state, switched.state), { type: 'child', text: 'many' });
  expect(together.state.language === 'zh' || said(together).includes('Tom 是一个人')).toBe(true);
  expect(said(together)).toContain('Tom 是一个人');
  expect(said(together)).not.toMatch(/Tom is one person/);
  expect(together.effects.find((effect) => effect.kind === 'say')).toMatchObject({ language: 'zh' });
  expect(third.stepIndex).toBe(1);
});
