import { expect, it } from 'vitest';
import { planProblems, splitSentences, startTalk, stepTalk, type TeachItem, type TeachOutput, type TeachPlan } from './index';

const item: TeachItem = { id: 'm', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5', check: { kind: 'arith', expr: '13-8' } };
const plan: TeachPlan = { whyWrong: '6 加 8 是 14。', noteFits: false, noteId: null, closingQuestion: '你先做了什么？', steps: [
  { goal: '看个位', question: '3 够减 8 吗？', hint: '3 比 8 大还是小？', together: '不够减。',
    check: { kind: 'accepted', accepted: ['不够'], wrong: ['够'] }, hintCheck: { kind: 'accepted', accepted: ['小'], wrong: ['大'] } },
  { goal: '合起来', question: '13 减 8 得几？', hint: '拿走八个还剩多少？', together: '13 − 8 = 5。',
    check: { kind: 'calc', expr: '13-8', expected: 5 }, hintCheck: { kind: 'calc', expr: '13-8', expected: 5 } },
] };
const speech = (turn: TeachOutput) => turn.effects.flatMap((e) => e.kind === 'say' ? [e.text] : []);
const say = (state: TeachOutput['state'], text: string) => stepTalk(state, { type: 'child', text });

it('PLAN: the opening repeats a wrong worksheet equation as a quotation without validating it as a claim', { meta: { guards: ['R367.26'] } }, () => {
  const written = { ...item, studentAnswer: '13-8=6' };
  expect(planProblems(plan, written)).toEqual([]);
  expect(speech(startTalk(written, plan))[0]).toContain('13-8=6');
});

it('PLAN: punctuation in the written and correct sentences stays inside their quotations', { meta: { guards: ['R367.27'] } }, () => {
  const sentenceItem: TeachItem = { id: 'c', kind: 'chinese', question: '我、爱、妈妈，连词成句。', studentAnswer: '妈妈爱我。', correctAnswer: '我爱妈妈。' };
  const phrase = { ...plan.steps[0]!, goal: '找称呼', question: '哪个词说的是谁？', hint: '哪个称呼是家人？', together: '对，是妈妈。',
    check: { kind: 'accepted' as const, accepted: ['妈妈'] }, hintCheck: { kind: 'accepted' as const, accepted: ['妈妈'] } };
  const complete = { ...phrase, goal: '排好顺序', question: '连起来怎么说？', hint: '先说谁，然后连起来怎么说？', together: '我爱妈妈。',
    check: { kind: 'accepted' as const, accepted: ['我爱妈妈'] }, hintCheck: { kind: 'accepted' as const, accepted: ['我爱妈妈'] } };
  const lesson = { ...plan, whyWrong: '把两个称呼调换了。', steps: [phrase, complete] };
  expect(planProblems(lesson, sentenceItem)).toEqual([]);
  expect(splitSentences(speech(startTalk(sentenceItem, lesson))[0]!).length).toBe(2);
});

it('STEP: after an early answer silence and confusion still yield at most two sentences', { meta: { guards: ['R367.28'] } }, () => {
  const early = say(startTalk(item, plan).state, '5');
  expect(early.state.awaitingHow).toBe(true);
  const events = [{ type: 'silence', elapsedMs: 8000 }, { type: 'dont_understand' }] as const;
  expect(events.flatMap((event) => speech(stepTalk(early.state, event))).map((line) => splitSentences(line).length)).toEqual([2, 2]);
});

it('PLAN: maths in English checks the question the child actually hears', { meta: { guards: ['R367.29'] } }, () => {
  const englishMath: TeachItem = { ...item, kind: 'math_en', question: 'There are 13 birds. 8 fly away. How many are left?' };
  const first = { ...plan.steps[0]!, question: 'fly away 就是飞走，鸟变多还是变少？', questionZh: '鸟变多还是变少？' };
  expect(planProblems({ ...plan, steps: [first, plan.steps[1]!] }, englishMath).join(' ')).toMatch(/English key words/);
});

it('STEP: the last step stays active after a wrong reply and closes only at the third miss', { meta: { guards: ['R367.30'] } }, () => {
  const last = say(startTalk(item, plan).state, '不够');
  const turns = ['6', '6', '6'].reduce((states, text) => [...states, say(states.at(-1)!.state, text)], [last]);
  expect(turns.map((turn) => [turn.state.stepIndex, turn.state.inClosing])).toEqual([[1, false], [1, false], [1, false], [1, true]]);
});

it('STEP: reaching twenty turns stops without either speaking or revealing the key', { meta: { guards: ['R367.31'] } }, () => {
  const before = { ...startTalk(item, plan).state, turns: 19 };
  const end = say(before, '嗯');
  expect(end.effects).toContainEqual({ kind: 'end', reason: 'max_turns', revealAnswer: false });
  expect(speech(end).join('')).not.toContain(item.correctAnswer);
});

it('STEP: repeat and thinking time keep the same question and preserve misses', { meta: { guards: ['R367.32'] } }, () => {
  const waiting = say(startTalk(item, plan).state, '够');
  const repeat = say(waiting.state, '再说一遍');
  const think = say(repeat.state, '让我想一想');
  expect(speech(repeat)).toEqual([plan.steps[0]!.hint]);
  expect(think.effects).toEqual([{ kind: 'wait' }]);
  expect(think.state).toMatchObject({ stepIndex: 0, misses: 1 });
});

it('PLAN: a person’s name alone adds no maths keyword, and a mixed translation still gives the whole question', { meta: { guards: ['R367.42'] } }, () => {
  const englishMath: TeachItem = { ...item, kind: 'math_en', question: 'Sam has 13 birds. 8 fly away. How many are left?' };
  const named = { ...plan.steps[0]!, question: 'fly away 是飞走，鸟变多了还是变少了？', questionZh: 'Sam 的鸟变多了还是变少了？' };
  const mixed = { ...named, questionZh: 'Sam 有 13 只 birds，飞走了 8 只，还剩几只？' };
  expect(planProblems({ ...plan, steps: [named, plan.steps[1]!] }, englishMath).join(' ')).toMatch(/English key words/);
  const noEnglish = { ...named, questionZh: '树上有13只小鸟，走了8只，剩几只？' };
  for (const first of [mixed, noEnglish]) {
    expect(planProblems({ ...plan, steps: [first, plan.steps[1]!] }, englishMath).join(' ')).toMatch(/translates the whole English question/);
  }
});
