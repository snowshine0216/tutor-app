import { expect, it } from 'vitest';
import { startTalk, stepTalk, type TeachItem, type TeachOutput, type TeachPlan } from './index';

const mathItem: TeachItem = {
  id: 'm1', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5',
  check: { kind: 'arith', expr: '13-8' },
  note: { id: 1, topic: '破十法', state: 'learned', note: '先从 10 里减' },
};

const mathPlan: TeachPlan = {
  noteFits: true, noteId: 1,
  steps: [
    { goal: '看个位', question: '13 的个位是 3，3 够减 8 吗？', check: { kind: 'accepted', accepted: ['不够'] }, hint: '3 比 8 小吗？', together: '不够减。' },
    { goal: '破十法拆分', question: '我们学过破十法，13 可以分成 10 和几？', check: { kind: 'calc', expr: '13-10', expected: 3 }, hint: '10 和几合成 13？', together: '分成 10 和 3。' },
    { goal: '先从 10 减', question: '先从 10 里拿走 8，还剩几个？', check: { kind: 'calc', expr: '10-8', expected: 2 }, hint: '10 根手指弯下 8 根。', together: '10 − 8 = 2。' },
    { goal: '合起来', question: '还有 3 个没动，合起来是几个？', check: { kind: 'calc', expr: '2+3', expected: 5 }, hint: '2 和 3 合起来。', together: '2 + 3 = 5。' },
  ],
  closingQuestion: '你是先从哪个数里减的？',
};

const enItem: TeachItem = {
  id: 'e1', kind: 'english', question: 'Tom ___ happy. (is / are)', options: ['is', 'are'],
  studentAnswer: 'are', correctAnswer: 'is',
};

const enPlan: TeachPlan = {
  noteFits: false, noteId: null,
  steps: [
    { goal: 'count', question: 'Is Tom one person or many?', questionZh: 'Tom 是一个人还是很多人？', check: { kind: 'accepted', accepted: ['one'], wrong: ['many'] }, hint: 'One boy or many?', hintZh: '一个男孩还是很多？', together: 'Tom is one person.', togetherZh: 'Tom 是一个人。' },
    { goal: 'pick', question: 'Use is or are?', questionZh: '用 is 还是 are？', check: { kind: 'accepted', accepted: ['is'], wrong: ['are'] }, hint: 'One uses is or are?', hintZh: '一个人用 is 还是 are？', together: 'We use is.', togetherZh: '我们用 is。' },
  ],
  closingQuestion: 'Which word helped you?',
};

const says = (out: TeachOutput) => out.effects.flatMap((e) => e.kind === 'say' ? [e.text] : []);

it('STEP: ack or off-topic after closing or how-question re-prompts once then finishes', { meta: { guards: ['R369.7'] } }, () => {
  const early = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'child', text: '5' });
  const ack1 = stepTalk(early.state, { type: 'child', text: '嗯' });
  expect(ack1.state.status).toBe('active');
  expect(says(ack1).join('')).toContain('你是怎么想的？');
  const ack2 = stepTalk(ack1.state, { type: 'child', text: '懂了' });
  expect(ack2.state.status).toBe('ended_done');

  const atClosing = ['不够', '3', '2', '5'].reduce((st, text) => stepTalk(st, { type: 'child', text }).state, startTalk(mathItem, mathPlan).state);
  const off1 = stepTalk(atClosing, { type: 'child', text: '我想去看动画片' });
  expect(off1.state.status).toBe('active');
  expect(off1.effects).toContainEqual(expect.objectContaining({ kind: 'say', reason: 'off_topic', returnQuestion: mathPlan.closingQuestion }));
  const off2 = stepTalk(off1.state, { type: 'child', text: '我想去看动画片' });
  expect(off2.state.status).toBe('ended_done');
});

it('FIND: end names a knowledge point only if a line named it or a step used it before the end', { meta: { guards: ['R369.8'] } }, () => {
  const early = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'child', text: '5' });
  const doneEarly = stepTalk(early.state, { type: 'child', text: '我心里算的' });
  expect(says(doneEarly).join('')).not.toContain('破十法');
  expect(doneEarly.effects.find((e) => e.kind === 'end')).not.toHaveProperty('knowledgePoint');

  const full = ['不够', '3', '2', '5', '从 10 里减'].reduce<TeachOutput>(
    (out, text) => stepTalk(out.state, { type: 'child', text }),
    startTalk(mathItem, mathPlan),
  );
  expect(says(full).join('')).toContain('破十法');
  expect(full.effects.find((e) => e.kind === 'end')).toMatchObject({ kind: 'end', revealAnswer: true, knowledgePoint: '破十法' });
});

it('STEP: reveal_answer speaks a neutral line without celebratory praise', { meta: { guards: ['R369.9'] } }, () => {
  const zh = stepTalk(startTalk(mathItem, mathPlan).state, { type: 'reveal_answer', via: 'tap' });
  expect(zh.state.status).toBe('ended_revealed');
  expect(says(zh).join('')).toContain('5');
  expect(says(zh).join('')).not.toContain('太棒了');
  expect(zh.effects.find((e) => e.kind === 'end')).not.toHaveProperty('knowledgePoint');

  const en = stepTalk(startTalk(enItem, enPlan).state, { type: 'reveal_answer', via: 'tap' });
  expect(en.state.status).toBe('ended_revealed');
  expect(says(en).join('')).toContain('is');
  expect(says(en).join('')).not.toMatch(/great job/i);
});

it('STEP: silence reaching the turn limit stops without revealing the answer', { meta: { guards: ['R369.10'] } }, () => {
  const atLimit = { ...startTalk(mathItem, mathPlan).state, turns: 19 };
  const end = stepTalk(atLimit, { type: 'silence', elapsedMs: 8000 });
  expect(end.state.status).toBe('ended_turns');
  expect(end.effects).toContainEqual({ kind: 'end', reason: 'max_turns', revealAnswer: false });
  expect(says(end).join('')).not.toContain(mathItem.correctAnswer);
});

it('FIND: finishing a fitting review plan credits an unnamed method after the recap', { meta: { guards: ['R367.146'] } }, () => {
  const item = { ...mathItem, note: { ...mathItem.note!, state: 'review' as const } };
  const plan = { ...mathPlan, steps: mathPlan.steps.map((step) => ({ ...step,
    goal: step.goal.replace('破十法', ''), question: step.question.replace('我们学过破十法，', '') })) };
  const started = startTalk(item, plan).state;
  const send = (state: typeof started, text: string) => stepTalk(state, { type: 'child', text });
  const recap = ['不够', '3', '2', '5'].reduce((state, text) => send(state, text).state, started);
  const end = send(recap, '先看个位');
  expect(end.effects).toContainEqual({ kind: 'end', reason: 'done', revealAnswer: true, knowledgePoint: '破十法' });
  expect(JSON.stringify(end.effects)).not.toContain('我们学过');
  const early = startTalk(item, { ...plan, steps: plan.steps.map((step, i) => i ? step : { ...step, question: '先用破十法看看，3 够减 8 吗？' }) }).state;
  expect(send(send(early, '5').state, '我心算').effects).toContainEqual({ kind: 'end', reason: 'done', revealAnswer: true });
});
