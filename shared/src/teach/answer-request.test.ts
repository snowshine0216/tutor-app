import { expect, it } from 'vitest';
import { startTalk, stepTalk, type TeachItem, type TeachOutput, type TeachPlan } from './index';

const mathItem: TeachItem = { id: 'm1', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5', check: { kind: 'arith', expr: '13-8' } };
const mathPlan: TeachPlan = {
  noteFits: false, noteId: null, closingQuestion: '你先从哪个数里减的？',
  steps: [
    { goal: '看个位', question: '3 够减 8 吗？', hint: '3 比 8 小吗？', clue: '看看个位。', together: '不够减。',
      check: { kind: 'accepted', accepted: ['不够'], wrong: ['够'] }, hintCheck: { kind: 'accepted', accepted: ['小'], wrong: ['大'] } },
    { goal: '合起来', question: '13 减 8 等于几？', hint: '拿走 8 个还剩几个？', clue: '先从 10 里减。', together: '13 − 8 = 5。',
      check: { kind: 'calc', expr: '13-8', expected: 5 }, hintCheck: { kind: 'calc', expr: '13-8', expected: 5 } },
  ],
};
const enItem: TeachItem = { id: 'e1', kind: 'english', question: 'Tom ___ happy. (is / are)', options: ['is', 'are'], studentAnswer: 'are', correctAnswer: 'is' };
const enPlan: TeachPlan = {
  noteFits: false, noteId: null, closingQuestion: 'Which word helped you?',
  steps: [
    { goal: 'count', question: 'Is Tom one person or many?', questionZh: 'Tom 是一个人还是很多人？', hint: 'One boy or many?', hintZh: '一个男孩还是很多？',
      clue: 'Look at Tom.', clueZh: '看看 Tom。', together: 'Tom is one person.', togetherZh: 'Tom 是一个人。',
      check: { kind: 'accepted', accepted: ['one'], wrong: ['many'] }, hintCheck: { kind: 'accepted', accepted: ['one'], wrong: ['many'] } },
    { goal: 'pick', question: 'Use is or are?', questionZh: '用 is 还是 are？', hint: 'One uses is or are?', hintZh: '一个人用 is 还是 are？',
      clue: 'Look at the blank.', clueZh: '看看空格。', together: 'We use is.', togetherZh: '我们用 is。',
      check: { kind: 'accepted', accepted: ['is'], wrong: ['are'] }, hintCheck: { kind: 'accepted', accepted: ['is'], wrong: ['are'] } },
  ],
};

const says = (out: TeachOutput) => out.effects.flatMap((effect) => effect.kind === 'say' ? [effect.text] : []).join('');
const ask = (state: ReturnType<typeof startTalk>['state'], text: string) => stepTalk(state, { type: 'child', text });

it('STEP: the first spoken answer request gives a smaller hint and is not a miss', { meta: { guards: ['R367.126'] } }, () => {
  const start = startTalk(mathItem, mathPlan).state;
  const first = ask(start, '告诉我答案');
  expect(first.state.status).toBe('active');
  expect(first.state.misses).toBe(0);
  expect(says(first)).toContain('3 比 8 小吗？');
  expect(says(first)).not.toContain('答案是');
  expect(first.effects.some((effect) => effect.kind === 'end')).toBe(false);
});

it('STEP: the second spoken answer request reveals the key and ends the talk', { meta: { guards: ['R367.127'] } }, () => {
  const first = ask(startTalk(mathItem, mathPlan).state, '看答案');
  const second = ask(first.state, '我想看答案');
  expect(second.state.status).toBe('ended_revealed');
  expect(says(second)).toContain('答案是');
  expect(says(second)).toContain('5');
  expect(says(second)).not.toContain('太棒了');
});

it('STEP: a second answer request still reveals after a step in between', { meta: { guards: ['R367.128'] } }, () => {
  const first = ask(startTalk(mathItem, mathPlan).state, '直接告诉我答案');
  const next = ask(first.state, '不够');
  const second = ask(next.state, '看答案');
  expect(next.state.stepIndex).toBe(1);
  expect(second.state.status).toBe('ended_revealed');
  expect(says(second)).toContain('5');
});

it('STEP: a first answer request with the hint open gives the clue and the hint question', { meta: { guards: ['R367.129'] } }, () => {
  const opened = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'dont_understand' });
  const first = ask(opened.state, '看答案');
  expect(opened.state.awaitingHint).toBe(true);
  expect(says(first)).toContain('看看个位。');
  expect(says(first)).toContain('3 比 8 小吗？');
  expect(first.state.misses).toBe(opened.state.misses);
  expect(says(first)).not.toContain('答案是');
});

it('STEP: an English talk answers the first request in the language of the step', { meta: { guards: ['R367.130'] } }, () => {
  const first = ask(startTalk(enItem, enPlan).state, 'tell me the answer');
  expect(first.state.language).toBe('en');
  expect(says(first)).toContain('One boy or many?');
  expect(says(first)).not.toMatch(/[\u3400-\u9fff]/);
  expect(says(first)).not.toMatch(/answer is/i);
});

it('STEP: the first spoken request at the how-question or recap reveals the answer', { meta: { guards: ['R367.131'] } }, () => {
  const how = ask(startTalk(mathItem, mathPlan).state, '5');
  const atHow = ask(how.state, '看答案');
  expect(how.state.awaitingHow).toBe(true);
  expect(atHow.state.status).toBe('ended_revealed');
  const closed = ask(ask(ask(startTalk(mathItem, mathPlan).state, '不够').state, '3').state, '5');
  const atRecap = ask(closed.state, 'show me the answer');
  expect(closed.state.inClosing).toBe(true);
  expect(atRecap.state.status).toBe('ended_revealed');
});

it('STEP: a tap on 看答案 reveals at once on turn 1', { meta: { guards: ['R367.132'] } }, () => {
  const tapped = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'reveal_answer', via: 'tap' });
  expect(tapped.state.status).toBe('ended_revealed');
  expect(says(tapped)).toContain('答案是');
  expect(says(tapped)).toContain('5');
});
