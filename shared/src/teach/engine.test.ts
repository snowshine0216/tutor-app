import { describe, expect, it } from 'vitest';
import { startTalk, stepTalk, type TeachItem, type TeachPlan } from './index';

const mathItem: TeachItem = {
  id: 'm1', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5',
  check: { kind: 'arith', expr: '13-8' },
  note: { id: 1, topic: '破十法', state: 'learned', note: '先从 10 里减' },
};

const mathPlan: TeachPlan = {
  whyWrong: '6 加 8 不是 13。', noteFits: true, noteId: 1,
  steps: [
    { goal: '看个位', question: '13 的个位是 3，3 够减 8 吗？', check: { kind: 'accepted', accepted: ['不够'] }, hint: '3 比 8 小。', together: '不够减。' },
    { goal: '破十法拆分', question: '我们学过破十法，13 可以分成 10 和几？', check: { kind: 'calc', expr: '13-10', expected: 3 }, hint: '10 和几合成 13？', together: '分成 10 和 3。' },
    { goal: '先从 10 减', question: '先从 10 里拿走 8，还剩几个？', check: { kind: 'calc', expr: '10-8', expected: 2 }, hint: '10 根手指弯下 8 根。', together: '10 − 8 = 2。' },
    { goal: '合起来', question: '还有 3 个没动，合起来是几个？', check: { kind: 'calc', expr: '2+3', expected: 5 }, hint: '2 和 3 合起来。', together: '2 + 3 = 5。' },
  ],
  closingQuestion: '你是先从哪个数里减的？',
};

const noNoteEnItem: TeachItem = { id: 'e1', kind: 'english', question: 'Tom ___ happy.', options: ['is', 'are'], studentAnswer: 'are', correctAnswer: 'is' };
const noNoteEnPlan: TeachPlan = {
  whyWrong: 'Tom 是一个人。', noteFits: false, noteId: null,
  steps: [
    { goal: 'count', question: 'Is Tom one or many?', questionZh: 'Tom 是一个人还是好几个人？', check: { kind: 'accepted', accepted: ['one'], wrong: ['many'] }, hint: 'Is Tom one boy?', hintZh: 'Tom 是一个男孩吗？', together: 'Tom is one.', togetherZh: 'Tom 是一个人。' },
    { goal: 'pick', question: 'Use is or are?', questionZh: '用 is 还是 are？', check: { kind: 'accepted', accepted: ['is'], wrong: ['are'] }, hint: 'One uses is?', hintZh: '一个人用 is 吗？', together: 'Use is.', togetherZh: '用 is。' },
  ],
  closingQuestion: '你是看哪个词知道的？',
};
const zhNoNoteItem: TeachItem = { id: 'c1', kind: 'chinese', question: '“林”是什么结构？', options: ['左右结构', '上下结构'], studentAnswer: '上下结构', correctAnswer: '左右结构' };
const zhNoNotePlan: TeachPlan = {
  whyWrong: '不是上下结构。', noteFits: false, noteId: null,
  steps: [
    { goal: '看左右', question: '“林”由哪两个一样的字组成？', check: { kind: 'accepted', accepted: ['木'], wrong: ['水'] }, hint: '左边是木吗？', together: '左边和右边都是木。' },
    { goal: '定结构', question: '两个木并排是什么结构？', check: { kind: 'accepted', accepted: ['左右结构'], wrong: ['上下结构'] }, hint: '是左右排还是上下排？', together: '左右结构。' },
  ],
  closingQuestion: '你是怎么看出来的？',
};

describe('teach engine', () => {
  it('FIND: unrelated note counts as no note and learned note is recalled by name', { meta: { guards: ['R365.1'] } }, () => {
    const unfitPlan: TeachPlan = { ...mathPlan, noteFits: false, noteId: null, steps: mathPlan.steps.map((s) => ({ ...s, question: s.question.replace('我们学过破十法，', '') })) };
    expect(startTalk(mathItem, unfitPlan).state.activeNote).toBeNull();
    expect(startTalk(mathItem, mathPlan).state.activeNote?.topic).toBe('破十法');
  });

  it('FIND: learned note says 我们学过 while review or no note does not', { meta: { guards: ['R365.2'] } }, () => {
    const learnedStep2 = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'child', text: '不够' });
    expect(learnedStep2.effects.some((e) => e.kind === 'say' && e.text.includes('我们学过'))).toBe(true);
    const reviewItem: TeachItem = { ...mathItem, note: { ...mathItem.note!, state: 'review' } };
    const reviewPlan: TeachPlan = { ...mathPlan, steps: mathPlan.steps.map((s) => ({ ...s, question: s.question.replace('我们学过破十法，', '') })) };
    const reviewStep2 = stepTalk(startTalk(reviewItem, reviewPlan).state, { type: 'child', text: '不够' });
    expect(reviewStep2.effects.some((e) => e.kind === 'say' && e.text.includes('我们学过'))).toBe(false);
  });

  it('FIND: closing turn asks what she did first and names the knowledge point at the end', { meta: { guards: ['R365.5'] } }, () => {
    const atLast = ['不够', '3', '2'].reduce((st, text) => stepTalk(st, { type: 'child', text }).state, startTalk(mathItem, mathPlan).state);
    const toClosing = stepTalk(atLast, { type: 'child', text: '5' });
    expect(toClosing.effects.some((e) => e.kind === 'say' && e.reason === 'closing' && e.text.includes(mathPlan.closingQuestion))).toBe(true);
    const done = stepTalk(toClosing.state, { type: 'child', text: '从 10 里减' });
    expect(done.state.status).toBe('ended_done');
    expect(done.effects.some((e) => e.kind === 'end' && e.revealAnswer && e.knowledgePoint === '破十法')).toBe(true);
  });

  it('STEP: right answer praises and advances to the next step', { meta: { guards: ['R365.13'] } }, () => {
    const next = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'child', text: '不够' });
    expect([next.state.stepIndex, next.state.misses]).toEqual([1, 0]);
    expect(next.effects.some((e) => e.kind === 'say' && e.text.includes(mathPlan.steps[1]!.question))).toBe(true);
  });

  it('STEP: wrong answer says why and stays on the same step with a smaller question', { meta: { guards: ['R365.14'] } }, () => {
    const s1 = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'child', text: '不够' }).state;
    const wrong = stepTalk(s1, { type: 'child', text: '4' });
    expect([wrong.state.stepIndex, wrong.state.misses]).toEqual([1, 1]);
    expect(wrong.effects.some((e) => e.kind === 'say' && e.source === 'model' && e.reason === 'wrong')).toBe(true);
  });

  it('STEP: missing the same step twice triggers look-again and a concrete hint', { meta: { guards: ['R365.15'] } }, () => {
    const s1 = ['不够', '4'].reduce((st, text) => stepTalk(st, { type: 'child', text }).state, startTalk(mathItem, mathPlan).state);
    const miss2 = stepTalk(s1, { type: 'child', text: '6' });
    expect([miss2.state.stepIndex, miss2.state.misses]).toEqual([1, 2]);
    const lookup = miss2.effects.find((e) => e.kind === 'lookup');
    expect(lookup?.kind === 'lookup' && lookup.trigger === 'miss_twice' && lookup.query !== mathItem.question).toBe(true);
    expect(miss2.effects.some((e) => e.kind === 'say' && e.reason === 'miss_twice')).toBe(true);
  });

  it('STEP: third miss does the step together with her and moves on', { meta: { guards: ['R365.16'] } }, () => {
    const s2 = ['不够', '4', '6'].reduce((st, text) => stepTalk(st, { type: 'child', text }).state, startTalk(mathItem, mathPlan).state);
    const miss3 = stepTalk(s2, { type: 'child', text: '7' });
    expect([miss3.state.stepIndex, miss3.state.misses]).toEqual([2, 0]);
    expect(miss3.effects.some((e) => e.kind === 'say' && e.reason === 'together' && e.text.includes('分成 10 和 3'))).toBe(true);
  });

  it('STEP: 不知道 counts as a miss without saying 不对', { meta: { guards: ['R365.17'] } }, () => {
    const dk = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'child', text: '不知道' });
    expect([dk.state.stepIndex, dk.state.misses]).toEqual([0, 1]);
    expect(dk.effects.filter((e) => e.kind === 'say').every((e) => !e.text.includes('不对'))).toBe(true);
  });

  it('STEP: only 嗯 or 懂了 never advances the step', { meta: { guards: ['R365.18'] } }, () => {
    const r1 = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'child', text: '嗯' });
    const r2 = stepTalk(r1.state, { type: 'child', text: '懂了' });
    expect([r1.state.stepIndex, r2.state.stepIndex]).toEqual([0, 0]);
    expect(r1.effects.some((e) => e.kind === 'say' && e.reason === 'ack_only')).toBe(true);
    expect(r2.effects.some((e) => e.kind === 'say' && e.reason === 'ack_only')).toBe(true);
  });

  // Historical guard retained. Round 5 replaces the soft miss with a narrower question.
  it('STEP: second unclear answer in a row becomes a soft miss without 不对', { meta: { guards: ['R365.52'] } }, () => {
    const u1 = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'child', text: '鸟儿飞来飞去' });
    expect([u1.state.stepIndex, u1.state.misses]).toEqual([0, 0]);
    expect(u1.effects.some((e) => e.kind === 'say' && e.reason === 'clarify')).toBe(true);
    const u2 = stepTalk(u1.state, { type: 'child', text: '树叶落下来了' });
    expect([u2.state.stepIndex, u2.state.misses]).toEqual([0, 0]);
    expect(u2.effects.some((e) => e.kind === 'say' && e.reason === 'clarify')).toBe(true);
    expect(u2.effects.filter((e) => e.kind === 'say').every((e) => !e.text.includes('不对'))).toBe(true);
  });

  it('FIND: looked-up note never becomes activeNote or knowledge point at the end', { meta: { guards: ['R365.36'] } }, () => {
    const asked = stepTalk(startTalk(noNoteEnItem, noNoteEnPlan).state, { type: 'child', text: '为什么？' });
    const lookup = asked.effects.find((e) => e.kind === 'lookup');
    const clock = { id: 99, topic: '认识钟表', state: 'learned' as const, note: '分针指12' };
    const fed = stepTalk(asked.state, { type: 'note_looked_up', query: lookup?.kind === 'lookup' ? lookup.query : '', note: clock });
    expect(fed.state.activeNote).toBeNull();
    const toClose = stepTalk(stepTalk(fed.state, { type: 'child', text: 'one' }).state, { type: 'child', text: 'is' }).state;
    const done = stepTalk(toClose, { type: 'child', text: 'Tom' });
    expect(done.effects.some((e) => e.kind === 'say' && e.text.includes('认识钟表'))).toBe(false);
    expect(done.effects.some((e) => e.kind === 'end' && e.knowledgePoint === undefined)).toBe(true);
  });

  it('STEP: second miss sends the turn to the speaker model with the plan hint as safe line', { meta: { guards: ['R365.37'] } }, () => {
    const s1 = ['不够', '4'].reduce((st, text) => stepTalk(st, { type: 'child', text }).state, startTalk(mathItem, mathPlan).state);
    const miss2 = stepTalk(s1, { type: 'child', text: '6' });
    const sayEff = miss2.effects.find((e) => e.kind === 'say' && e.reason === 'miss_twice');
    expect(sayEff?.kind === 'say' && sayEff.source === 'model').toBe(true);
    expect(sayEff?.kind === 'say' && sayEff.text.includes(mathPlan.steps[1]!.hint)).toBe(true);
  });

  it('STEP: second miss hint wording fits the subject and omits fingers/dots for non-maths', { meta: { guards: ['R365.38'] } }, () => {
    const zhM2 = stepTalk(stepTalk(startTalk(zhNoNoteItem, zhNoNotePlan).state, { type: 'child', text: '水' }).state, { type: 'child', text: '水' });
    const zhSay = zhM2.effects.find((e) => e.kind === 'say' && e.reason === 'miss_twice');
    expect(zhSay?.kind === 'say' && !zhSay.text.includes('手指') && !zhSay.text.includes('圆点')).toBe(true);
    const enM2 = stepTalk(stepTalk(startTalk(noNoteEnItem, noNoteEnPlan).state, { type: 'child', text: 'many' }).state, { type: 'child', text: 'many' });
    const enSay = enM2.effects.find((e) => e.kind === 'say' && e.reason === 'miss_twice');
    expect(enSay?.kind === 'say' && !enSay.text.includes('手指') && !enSay.text.includes('圆点')).toBe(true);
  });
});

it('STEP: consecutive unclear replies offer choices without spending any misses', { meta: { guards: ['R367.51'] } }, () => {
  const first = { ...mathPlan.steps[0]!, check: { kind: 'accepted' as const, accepted: ['不够'], wrong: ['够'] } };
  const start = startTalk(mathItem, { ...mathPlan, steps: [first, ...mathPlan.steps.slice(1)] });
  const turn = ['鸟儿飞来飞去', '树叶落下来了'].reduce(
    (prev, text) => stepTalk(prev.state, { type: 'child', text }), start,
  );
  expect(turn.state).toMatchObject({ stepIndex: 0, misses: 0, awaitingHint: false });
  expect(turn.effects[0]).toMatchObject({ reason: 'clarify', text: '你可以选“不够”还是“够”？' });
});

it('STEP: asking for help opens a hint and timed silence counts at most once per reply', { meta: { guards: ['R367.68'] } }, () => {
  const first = { ...mathPlan.steps[0]!, hintCheck: { kind: 'accepted' as const, accepted: ['小'] } };
  const initial = startTalk(mathItem, { ...mathPlan, steps: [first, ...mathPlan.steps.slice(1)] }).state;
  const help = stepTalk(initial, { type: 'dont_understand' });
  expect(help.state).toMatchObject({ awaitingHint: true, misses: 0 });
  const silent = stepTalk(help.state, { type: 'silence', elapsedMs: 8000 });
  expect(silent.state).toMatchObject({ misses: 1, silenceCount: 1 });
  expect(stepTalk(silent.state, { type: 'silence', elapsedMs: 8000 }).state.misses).toBe(1);
});

it('STEP: a repeat between unclear replies starts a fresh clarification streak', { meta: { guards: ['R367.73'] } }, () => {
  const initial = startTalk(mathItem, mathPlan).state;
  const events = ['鸟儿飞来飞去', '再说一遍', '树叶落下来了'];
  const result = events.reduce((prev, text) => stepTalk(prev.state, { type: 'child', text }), { state: initial, effects: [] } as ReturnType<typeof stepTalk>);
  expect(result.state).toMatchObject({ unclearStreak: 1, misses: 0 });
  expect(result.effects[0]).toMatchObject({ reason: 'clarify', text: expect.stringContaining(mathPlan.steps[0]!.question) });
});
