import { describe, expect, it } from 'vitest';
import { startTalk, stepTalk, type TeachItem, type TeachPlan } from './index';
import { togetherAdvanceLine } from './lines';

const mathItem: TeachItem = {
  id: 'm1', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5',
  check: { kind: 'arith', expr: '13-8' },
  note: { id: 1, topic: '破十法', state: 'learned', note: '先从 10 里减' },
};

const mathPlan: TeachPlan = {
  noteFits: true, noteId: 1,
  steps: [
    { goal: '看个位', question: '13 的个位是 3，3 够减 8 吗？', check: { kind: 'accepted', accepted: ['不够'] }, hint: '3 比 8 小。', together: '不够减。' },
    { goal: '破十法拆分', question: '我们学过破十法，13 可以分成 10 和几？', check: { kind: 'calc', expr: '13-10', expected: 3 }, hint: '10 和几合成 13？', together: '分成 10 和 3。' },
    { goal: '先从 10 减', question: '先从 10 里拿走 8，还剩几个？', check: { kind: 'calc', expr: '10-8', expected: 2 }, hint: '10 根手指弯下 8 根。', together: '10 − 8 = 2。' },
    { goal: '合起来', question: '还有 3 个没动，合起来是几个？', check: { kind: 'calc', expr: '2+3', expected: 5 }, hint: '2 和 3 合起来。', together: '2 + 3 = 5。' },
  ],
  closingQuestion: '你是先从哪个数里减的？',
};

const enItem: TeachItem = {
  id: 'e1', kind: 'english', question: 'Tom ___ happy.', options: ['is', 'are'], studentAnswer: 'are', correctAnswer: 'is',
  note: { id: 2, topic: 'is and are', state: 'review', note: 'One person uses is.' },
};

const enPlan: TeachPlan = {
  noteFits: true, noteId: 2,
  steps: [
    { goal: 'count people', question: 'Look at "Tom". Is Tom one person or many?', questionZh: 'Tom 是一个人，还是好几个人？', check: { kind: 'accepted', accepted: ['one', 'one person', '一个人', '一个'], wrong: ['many', 'two', '好几个人'] }, hint: 'Is Tom just one boy?', hintZh: 'Tom 是一个男孩吗？', together: 'Tom is one person.', togetherZh: 'Tom 是一个人。' },
    { goal: 'pick verb', question: 'For one person, do we use "is" or "are"?', questionZh: '一个人要用 is 还是 are？', check: { kind: 'accepted', accepted: ['is'], wrong: ['are'] }, hint: 'One person goes with "is"?', hintZh: '一个人用 is 吗？', together: 'We use "is".', togetherZh: '我们用 is。' },
  ],
  closingQuestion: '你是看哪个词知道的？',
};

const threeStepEnPlan: TeachPlan = {
  ...enPlan,
  steps: [
    ...enPlan.steps,
    { goal: 'check', question: 'Read it: Tom ___ happy?', questionZh: '读一读：Tom 后面填什么？', check: { kind: 'accepted', accepted: ['is'], wrong: ['are'] }, hint: 'One person uses is?', hintZh: '一个人用 is 吗？', together: 'Tom is happy.', togetherZh: 'Tom is happy。' },
  ],
};

describe('teach engine edge cases', () => {
  it('STEP: a question at any time including while speaking triggers lookup and returns to the same step', { meta: { guards: ['R365.19'] } }, () => {
    const state = ['不够', '3'].reduce((prev, text) => stepTalk(prev, { type: 'child', text }).state, startTalk(mathItem, mathPlan).state);
    const asked = stepTalk(state, { type: 'child', text: '为什么不用 3 减？' });
    expect(asked.state.stepIndex).toBe(2);
    expect(asked.effects.some((e) => e.kind === 'lookup' && e.trigger === 'question')).toBe(true);
    expect(asked.effects.some((e) => e.kind === 'say' && e.reason === 'question' && e.returnQuestion === mathPlan.steps[2]!.question)).toBe(true);
  });

  it('STEP: off-topic talk gets one friendly sentence and repeats the same step', { meta: { guards: ['R365.20'] } }, () => {
    const off = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'child', text: '我想去看动画片' });
    expect(off.state.stepIndex).toBe(0);
    expect(off.effects.some((e) => e.kind === 'say' && e.reason === 'off_topic' && e.returnQuestion === mathPlan.steps[0]!.question)).toBe(true);
  });

  it('STEP: early final answer asks how she thought when right, stays on step when wrong', { meta: { guards: ['R365.21'] } }, () => {
    const start = startTalk(mathItem, mathPlan);
    const earlyRight = stepTalk(start.state, { type: 'child', text: '5' });
    expect(earlyRight.state.awaitingHow).toBe(true);
    expect(earlyRight.effects.some((e) => e.kind === 'say' && e.reason === 'early_right' && e.text.includes('你是怎么想的？'))).toBe(true);
    const finished = stepTalk(earlyRight.state, { type: 'child', text: '10减8加3' });
    expect(finished.state.status).toBe('ended_done');
    expect(finished.effects.some((e) => e.kind === 'end' && e.revealAnswer)).toBe(true);
    const atCalc = stepTalk(start.state, { type: 'child', text: '不够' }).state;
    const earlyWrong = stepTalk(atCalc, { type: 'child', text: '9' });
    expect([earlyWrong.state.awaitingHow, earlyWrong.state.stepIndex, earlyWrong.state.misses]).toEqual([false, 1, 1]);
  });

  it('STEP: silence prompts once after 8 seconds and then waits quietly', { meta: { guards: ['R365.22'] } }, () => {
    const start = startTalk(mathItem, mathPlan);
    expect(stepTalk(start.state, { type: 'silence', elapsedMs: 5000 }).effects).toEqual([{ kind: 'wait' }]);
    const s1 = stepTalk(start.state, { type: 'silence', elapsedMs: 8000 });
    expect(s1.state.silenceCount).toBe(1);
    expect(s1.effects.some((e) => e.kind === 'say' && e.reason === 'silence')).toBe(true);
    expect(stepTalk(s1.state, { type: 'silence', elapsedMs: 8000 }).effects).toEqual([{ kind: 'wait' }]);
  });

  it('STEP: 不想听了 or stop ends immediately without revealing the answer', { meta: { guards: ['R365.23'] } }, () => {
    const start = startTalk(mathItem, mathPlan);
    const s1 = stepTalk(start.state, { type: 'child', text: '不想听了' });
    const s2 = stepTalk(start.state, { type: 'stop' });
    expect([s1.state.status, s2.state.status]).toEqual(['ended_stopped', 'ended_stopped']);
    expect(s1.effects.some((e) => e.kind === 'end' && e.revealAnswer === false)).toBe(true);
    expect(s2.effects.some((e) => e.kind === 'end' && e.revealAnswer === false)).toBe(true);
  });

  it('STEP: ends automatically after 20 turns and suspect items have no talk', { meta: { guards: ['R365.24'] } }, () => {
    const suspect = startTalk({ ...mathItem, suspect: true }, mathPlan);
    expect(suspect.state.status).toBe('no_talk');
    expect(suspect.effects.some((e) => e.kind === 'say' && e.text.includes('大人'))).toBe(true);
    const ended = Array.from({ length: 20 }).reduce<ReturnType<typeof startTalk>['state']>((st) => stepTalk(st, { type: 'child', text: '嗯' }).state, startTalk(mathItem, mathPlan).state);
    expect(ended.status).toBe('ended_turns');
    expect(stepTalk(ended, { type: 'child', text: '不够' }).effects).toEqual([]);
  });

  it('STEP: English questions start in English and switch to Chinese on confusion, question or second miss', { meta: { guards: ['R365.25'] } }, () => {
    const start = startTalk(enItem, enPlan);
    expect(start.state.language).toBe('en');
    const confused = stepTalk(start.state, { type: 'child', text: '听不懂' });
    expect(confused.state.language).toBe('zh');
    expect(confused.effects.some((e) => e.kind === 'say' && e.text.includes('一个人'))).toBe(true);
    expect(stepTalk(start.state, { type: 'child', text: 'what does Tom mean?' }).state.language).toBe('zh');
    const miss1 = stepTalk(start.state, { type: 'child', text: 'many' });
    expect(miss1.state.language).toBe('en');
    expect(stepTalk(miss1.state, { type: 'child', text: 'two' }).state.language).toBe('zh');
  });

  it('STEP: ignores stale lookup events so concurrent events cannot corrupt state', () => {
    const start = startTalk(mathItem, mathPlan);
    const stale = stepTalk(start.state, { type: 'note_looked_up', query: 'other', note: null });
    expect(stale.state).toEqual(start.state);
    expect(stale.effects).toEqual([]);
  });

  it('STEP: English talk returns to English on next step after one switch and stays Chinese after two', { meta: { guards: ['R365.39'] } }, () => {
    const sw1 = stepTalk(startTalk(enItem, threeStepEnPlan).state, { type: 'child', text: '听不懂' });
    expect(sw1.state.language).toBe('zh');
    const step2 = stepTalk(sw1.state, { type: 'child', text: '一个人' });
    expect([step2.state.stepIndex, step2.state.language]).toEqual([1, 'en']);
    const sw2 = stepTalk(step2.state, { type: 'child', text: '听不懂' });
    expect(sw2.state.language).toBe('zh');
    const step3 = stepTalk(sw2.state, { type: 'child', text: 'is' });
    expect([step3.state.stepIndex, step3.state.language]).toEqual([2, 'zh']);
  });

  it('STEP: closing repeat, silence, question and 我不懂 return the closing question and 不知道 ends kindly', { meta: { guards: ['R365.40'] } }, () => {
    const atLast = ['不够', '3', '2'].reduce((st, text) => stepTalk(st, { type: 'child', text }).state, startTalk(mathItem, mathPlan).state);
    const closing = stepTalk(atLast, { type: 'child', text: '5' }).state;
    const rep = stepTalk(closing, { type: 'repeat' });
    expect(rep.effects.some((e) => e.kind === 'say' && e.text.includes(mathPlan.closingQuestion))).toBe(true);
    const sil = stepTalk(closing, { type: 'silence', elapsedMs: 8000 });
    expect(sil.effects.some((e) => e.kind === 'say' && e.text.includes(mathPlan.closingQuestion))).toBe(true);
    const q = stepTalk(closing, { type: 'child', text: '为什么要从10减？' });
    expect(q.effects.some((e) => e.kind === 'say' && e.returnQuestion === mathPlan.closingQuestion)).toBe(true);
    const du = stepTalk(closing, { type: 'dont_understand' });
    expect(du.effects.some((e) => e.kind === 'say' && e.text.includes(mathPlan.closingQuestion))).toBe(true);
    const dk = stepTalk(closing, { type: 'child', text: '不知道' });
    expect(dk.state.status).toBe('ended_done');
    const dkLine = dk.effects.find((e) => e.kind === 'say');
    expect(dkLine?.kind === 'say' && !dkLine.text.includes('太棒了') && dkLine.text.includes('5')).toBe(true);
  });

  it('STEP: closing praise fits subject and does not claim solo solve after a together step', { meta: { guards: ['R365.41'] } }, () => {
    const enClose = stepTalk(stepTalk(startTalk(enItem, enPlan).state, { type: 'child', text: 'one' }).state, { type: 'child', text: 'is' });
    const enSay = enClose.effects.find((e) => e.kind === 'say');
    expect(enSay?.kind === 'say' && /^Yes,/i.test(enSay.text) && !enSay.text.includes('算出来')).toBe(true);

    const sWithTogether = ['不够', '4', '6', '7'].reduce((st, text) => stepTalk(st, { type: 'child', text }).state, startTalk(mathItem, mathPlan).state);
    const afterTogether = stepTalk(stepTalk(sWithTogether, { type: 'child', text: '2' }).state, { type: 'child', text: '5' });
    const tSay = afterTogether.effects.find((e) => e.kind === 'say');
    expect(tSay?.kind === 'say' && !tSay.text.includes('你自己算出来的')).toBe(true);
  });

  it('STEP: only the first silence of a step counts as a turn and later silences never hit 20 turns', { meta: { guards: ['R365.42'] } }, () => {
    const afterFirst = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'silence', elapsedMs: 8000 });
    expect(afterFirst.state.turns).toBe(1);
    const afterMany = Array.from({ length: 25 }).reduce<ReturnType<typeof startTalk>['state']>((st) => stepTalk(st, { type: 'silence', elapsedMs: 8000 }).state, afterFirst.state);
    expect(afterMany.status).toBe('active');
    expect(afterMany.turns).toBe(1);
  });

  it('STEP: end line has at most two sentences and TeachState has no speaking field', { meta: { guards: ['R365.43'] } }, () => {
    const atLast = ['不够', '3', '2'].reduce((st, text) => stepTalk(st, { type: 'child', text }).state, startTalk(mathItem, mathPlan).state);
    const closing = stepTalk(atLast, { type: 'child', text: '5' }).state;
    const done = stepTalk(closing, { type: 'child', text: '从 10 里减' });
    const endSay = done.effects.find((e) => e.kind === 'say');
    const sentences = endSay?.kind === 'say' ? endSay.text.split(/[。！？!?]+/).filter((s) => s.trim()) : [];
    expect(sentences.length).toBeLessThanOrEqual(2);
    expect('speaking' in done.state).toBe(false);
  });

  it('STEP: an English step done together leaves a space before the next question', { meta: { guards: ['R367.87'] } }, () => {
    const step = { ...mathPlan.steps[0]!, together: 'She is one person.' };
    const next = { ...mathPlan.steps[1]!, question: 'Has or have?' };
    expect(togetherAdvanceLine(step, next, 'How did you start?', 'en')).toBe('She is one person. Has or have?');
    expect(togetherAdvanceLine(step, null, 'How did you start?', 'en')).toBe('She is one person. How did you start?');
    expect(togetherAdvanceLine({ ...step, together: '3 比 8 小。' }, { ...next, question: '够不够？' }, '', 'zh')).toBe('3 比 8 小。够不够？');
  });
});

it('STEP: the worksheet key beats the wrong list but a right step answer advances', { meta: { guards: ['R367.142'] } }, () => {
  const first = enPlan.steps[0]!;
  const check = { kind: 'accepted' as const, accepted: ['one', '一个'], wrong: ['is', 'are'] };
  const plan = { ...enPlan, steps: [{ ...first, check }, ...enPlan.steps.slice(1)] };
  const state = startTalk(enItem, plan).state;
  expect(stepTalk(state, { type: 'child', text: 'It is "is"' }).effects[0]).toMatchObject({ reason: 'early_right' });
  expect(stepTalk(state, { type: 'child', text: 'one' }).effects[0]).toMatchObject({ reason: 'next' });
});
