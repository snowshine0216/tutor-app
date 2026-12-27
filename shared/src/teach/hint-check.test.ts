import { expect, it } from 'vitest';
import { planProblems, startTalk, stepTalk, type TeachItem, type TeachPlan, type TeachStep } from './index';

const item: TeachItem = { id: 'm', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6',
  correctAnswer: '5', check: { kind: 'arith', expr: '13-8' } };
const hintCheck = { kind: 'accepted', accepted: ['小'], wrong: ['大'] } as const;
const first = { goal: '看个位', question: '3 够减 8 吗？', check: { kind: 'accepted', accepted: ['不够'], wrong: ['够'] },
  hint: '3 比 8 大还是小？', hintCheck, together: '不够减。' } as const;
const last = { goal: '求剩下的数', question: '13 减 8 得几？', hint: '拿走八个还剩多少？', together: '13 − 8 = 5。',
  check: { kind: 'calc', expr: '13-8', expected: 5 }, hintCheck: { kind: 'calc', expr: '13-8', expected: 5 } } as const;
const plan: TeachPlan = { whyWrong: '6 加 8 是 14。', noteFits: false, noteId: null, steps: [first, last], closingQuestion: '你先做了什么？' };

it('STEP: B4 a correct hint reply is praised and returns to the same question without a miss', { meta: { guards: ['R367.8'] } }, () => {
  const asking = stepTalk(startTalk(item, plan).state, { type: 'child', text: '够' });
  const hintRight = stepTalk(asking.state, { type: 'child', text: '我觉得小啊' });
  expect(hintRight.state).toMatchObject({ stepIndex: 0, misses: 1 });
  expect(hintRight.effects[0]).toMatchObject({ kind: 'say', text: `对！${first.question}` });
  expect(stepTalk(hintRight.state, { type: 'child', text: '不够' }).state.stepIndex).toBe(1);
});

it('PLAN: B4 rejects missing false and contradictory hint checks', { meta: { guards: ['R367.9'] } }, () => {
  const broken = [
    { ...first, hintCheck: undefined },
    { ...first, hintCheck: { kind: 'calc', expr: '3-8', expected: 5 } },
    { ...first, hintCheck: { ...hintCheck, wrong: ['小'] } },
  ] as TeachStep[];
  expect(broken.map((step) => planProblems({ ...plan, steps: [step, last] }, item).join(' ')))
    .toEqual(Array(3).fill(expect.stringMatching(/hint check/)));
});

it('PLAN: B4 a translated English hint needs an accepted reply in each language', { meta: { guards: ['R367.10'] } }, () => {
  const english: TeachItem = { ...item, kind: 'english', question: 'I see three ___. (frog / frogs)', correctAnswer: 'frogs', check: undefined };
  const enFirst: TeachStep = {
    ...first, question: 'One frog or many frogs?', questionZh: '是一只还是好多只？',
    check: { kind: 'accepted', accepted: ['many', '好多只'] },
    hint: 'Do we see more than one?', hintZh: '这里不止一个吗？',
    hintCheck: { kind: 'accepted', accepted: ['yes'] }, together: 'There are three.', togetherZh: '有三只。',
  } as TeachStep;
  const enLast: TeachStep = {
    ...last, question: 'Frog or frogs?', questionZh: '填 frog 还是 frogs？', hint: 'Which ends in s?', hintZh: 'frog 和 frogs 哪个以 s 结尾？',
    check: { kind: 'accepted', accepted: ['frogs'] }, hintCheck: { kind: 'accepted', accepted: ['frogs'] },
    together: 'Use frogs.', togetherZh: '用 frogs。',
  } as TeachStep;
  const proposed = { ...plan, steps: [enFirst, enLast] };
  expect(planProblems(proposed, english).join(' ')).toMatch(/hint check.*both languages/);
});

it('STEP: an open hint never hides the step answer or the final answer', { meta: { guards: ['R367.47'] } }, () => {
  const send = (state: ReturnType<typeof startTalk>['state'], text: string) => stepTalk(state, { type: 'child', text });
  const open = send(startTalk(item, plan).state, '够').state;
  expect(send(open, '不够').state).toMatchObject({ stepIndex: 1, misses: 0 });
  expect(send(open, '5').effects[0]).toMatchObject({ reason: 'early_right' });
  const calc = { kind: 'calc', expr: '10-8', expected: 2 } as const;
  const next = { ...last, question: '10 减 8 得几？', check: calc };
  for (const hintCheck of [calc, { kind: 'calc', expr: '9-8', expected: 1 } as const]) {
    const p = { ...plan, steps: [{ ...next, hintCheck }, last] };
    const hint = send(startTalk(item, p).state, '不知道').state;
    expect(send(hint, '2').state).toMatchObject({ stepIndex: 1, misses: 0 });
  }
});
