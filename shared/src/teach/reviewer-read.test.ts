import { expect, it } from 'vitest';
import { recoverReply } from './reply-reading';
import { readChildUtterance, startTalk, stepTalk, type TeachItem, type TeachPlan, type TeachStep } from './index';

const math: TeachItem = { id: 'm1', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5', check: { kind: 'arith', expr: '13-8' } };
const calc: TeachStep = { goal: '减', question: '从 10 里拿走 8，还剩几个？', check: { kind: 'calc', expr: '10-8', expected: 2 }, hint: '几？', together: '2。' };
const huiItem: TeachItem = { id: 'c-hui', kind: 'chinese', question: '你会吗？', options: ['会', '不会'], studentAnswer: '会', correctAnswer: '不会' };
const hui: TeachStep = { goal: '选', question: '会还是不会？', check: { kind: 'accepted', accepted: ['不会'], wrong: ['会'] }, hint: '再想想？', together: '不会。' };
const byeItem: TeachItem = { id: 'e-bye', kind: 'english', question: 'Hello or Bye?', options: ['Hello', 'Bye'], studentAnswer: 'Hello', correctAnswer: 'Bye' };
const bye: TeachStep = { goal: 'greet', question: 'Hello or Bye?', questionZh: 'Hello 还是 Bye？', check: { kind: 'accepted', accepted: ['Bye'], wrong: ['Hello'] }, hint: 'Which one?', hintZh: '哪一个？', together: 'Bye.', togetherZh: 'Bye。' };
const goItem: TeachItem = { id: 'e-go', kind: 'english', question: 'go or stop?', options: ['go', 'stop'], studentAnswer: 'go', correctAnswer: 'stop' };
const go: TeachStep = { goal: 'verb', question: 'go or stop?', questionZh: 'go 还是 stop？', check: { kind: 'accepted', accepted: ['stop'], wrong: ['go'] }, hint: 'Which?', hintZh: '哪一个？', together: 'stop.', togetherZh: '停。' };
const cmpItem: TeachItem = { id: 'cmp', kind: 'math_zh', question: '8 ○ 5', studentAnswer: '<', correctAnswer: '>', check: { kind: 'compare', left: '8', right: '5' } };
const cmp: TeachStep = { goal: '比', question: '8 ○ 5，填什么？', check: { kind: 'calc', expr: '8-5', expected: '>' }, hint: '哪个大？', together: '填 >。' };
const which: TeachStep = { goal: '比', question: '8 和 5 哪个大？', check: { kind: 'accepted', accepted: ['8'], wrong: ['5'] }, hint: '比一比？', together: '8 大。' };
const weekItem: TeachItem = { id: 'w', kind: 'chinese', question: '今天是星期几？', studentAnswer: '四', correctAnswer: '五' };
const week: TeachStep = { goal: '星期', question: '今天是星期几？', check: { kind: 'accepted', accepted: ['五', '星期五'] }, hint: '再想想？', together: '星期五。' };
const planOf = (step: TeachStep, closing = '你先看了哪里？'): TeachPlan =>
  ({ noteFits: false, noteId: null, steps: [step, { ...step, question: step.question, hint: step.hint }], closingQuestion: closing });
const tensItem: TeachItem = { id: 'cmp', kind: 'math_zh', question: '11 ○ 17', studentAnswer: '>', correctAnswer: '<',
  check: { kind: 'compare', left: '11', right: '17' } };
const tens: TeachStep = { goal: '比十位', question: '11 和 17 的十位一样吗？', check: { kind: 'accepted', accepted: ['一样'], wrong: ['不一样'] },
  hint: '先看左边？', together: '十位一样。' };
const tensPlan: TeachPlan = { noteFits: false, noteId: null, steps: [tens, { ...tens, question: '11 ○ 17，填什么？',
  check: { kind: 'calc', expr: '11○17', expected: '<' } }], closingQuestion: '你先比较了哪里？' };
const askingCmp: TeachStep = { ...tens, question: '11 ○ 17，填什么？', check: { kind: 'calc', expr: '11○17', expected: '<' } };
const earlyItem = (text: string): TeachItem => /9|14/.test(text) && !/11|17/.test(text)
  ? { ...tensItem, question: '9 ○ 14', check: { kind: 'compare', left: '9', right: '14' } } : tensItem;

it('STEP: a listed or printed option is read before stop and dont-know commands', { meta: { guards: ['R367.108'] } }, () => {
  expect(readChildUtterance('不会', hui, huiItem)).toEqual({ kind: 'answer', match: 'step', value: '不会' });
  expect(readChildUtterance('Bye', bye, byeItem)).toEqual({ kind: 'answer', match: 'step', value: 'Bye' });
  expect(readChildUtterance('stop', go, goItem)).toEqual({ kind: 'answer', match: 'step', value: 'stop' });
  expect(readChildUtterance('停', go, goItem)).toMatchObject({ kind: 'answer', match: 'step' });
  expect(readChildUtterance('不会', calc, math).kind).toBe('dont_know');
  expect(readChildUtterance('拜拜', calc, math).kind).toBe('stop');
  expect(readChildUtterance('bye', calc, math).kind).toBe('stop');
});

it('STEP: comparison replies are read by the calculator, and a false one is wrong', { meta: { guards: ['R367.109'] } }, () => {
  for (const text of ['8大于5', '8>5', '8比5大', '5小于8', '8大', '大于']) {
    expect(readChildUtterance(text, cmp, cmpItem), text).toMatchObject({ kind: 'answer', match: 'step' });
    expect(readChildUtterance(text, which, cmpItem), text).toMatchObject({ kind: 'answer', match: 'step' });
  }
  expect(readChildUtterance('8小于5', cmp, cmpItem)).toMatchObject({ kind: 'answer', match: 'wrong' });
  expect(readChildUtterance('8小于5', which, cmpItem)).toMatchObject({ kind: 'answer', match: 'wrong' });
  expect(readChildUtterance('5大', which, cmpItem)).toMatchObject({ kind: 'answer', match: 'wrong' });
});

it('STEP: a reader extract that is a weekday, month, clock, age or ordinal is not a maths answer', { meta: { guards: ['R367.110'] } }, () => {
  const state = startTalk(math, planOf(calc)).state;
  for (const said of ['星期五', '五月', '五点', '五岁', '第五', "5 o'clock"]) {
    expect(recoverReply(state, `我觉得是${said}`, said), said).toBeNull();
  }
  const weekday = startTalk(weekItem, planOf(week, '你怎么知道的？')).state;
  expect(recoverReply(weekday, '我写在本子上的是星期五呀', '星期五')).toMatchObject({ kind: 'answer', match: 'step' });
});

it('STEP: a second 不懂 on the same step counts as a miss', { meta: { guards: ['R367.111'] } }, () => {
  const start = startTalk(math, planOf(calc)).state;
  const first = stepTalk(start, { type: 'child', text: '不懂' });
  expect(first.state.misses).toBe(0);
  const second = stepTalk(first.state, { type: 'child', text: '听不懂' });
  expect(second.state.misses).toBe(1);
  expect(second.effects.some((effect) => effect.kind === 'say' && effect.reason === 'unknown')).toBe(true);
});

it('STEP: a spoken comparison must compare the two worksheet sides', { meta: { guards: ['R367.147'] } }, () => {
  const item: TeachItem = { ...cmpItem, question: '10+1 ○ 20-3', correctAnswer: '<', studentAnswer: '>',
    check: { kind: 'compare', left: '10+1', right: '20-3' } };
  const step: TeachStep = { ...cmp, question: item.question + '，填什么？', check: { kind: 'calc', expr: '10+1○20-3', expected: '<' } };
  for (const text of ['11小于17', '17大于11', '10+1 < 20-3']) {
    expect(readChildUtterance(text, step, item), text).toMatchObject({ kind: 'answer', match: 'step' });
  }
  expect(readChildUtterance('8大于5', step, item)).not.toMatchObject({ match: 'step' });
  expect(readChildUtterance('11大于17', step, item)).toMatchObject({ match: 'wrong' });
});

it('STEP: reader extracts keep the age, sign, clock and date context of the whole reply', { meta: { guards: ['R367.148'] } }, () => {
  const state = startTalk(math, planOf(calc)).state;
  for (const raw of ['我今年二岁', '我的答案是负二', '我写的是-2', '是2点', '我写的是2月', 'He is 2 years old', 'I wrote 2:00', 'I wrote March 2 on the paper']) {
    expect(recoverReply(state, raw, raw.includes('二') ? '二' : '2'), raw).toBeNull();
  }
  const dots = startTalk({ ...math, question: '13 个圆点拿走 8 个，剩多少？' }, planOf(calc)).state;
  expect(recoverReply(dots, '我写的是2点', '2')).toBeNull();
  expect(recoverReply(state, '我写的是负二颗星星', '负二颗星星')).toBeNull();
  expect(recoverReply(state, '我写在纸上了，2', '2')).toMatchObject({ match: 'step' });
});

it('STEP: a true complete comparison of the worksheet sides is the early final answer', { meta: { guards: ['R367.158'] } }, () => {
  const start = startTalk(tensItem, tensPlan).state;
  const reason = (text: string) => stepTalk(start, { type: 'child', text }).effects.find((effect) => effect.kind === 'say');
  for (const text of ['11小于17', '17大于11', '11<17', '<', '9小于14', '14大于9', '11 is less than 17', '17 is greater than 11'])
    expect(readChildUtterance(text, tens, earlyItem(text)), text).toMatchObject({ kind: 'answer', match: 'early_final' });
  expect(reason('11小于17')).toMatchObject({ reason: 'early_right' });
  expect(readChildUtterance('11大于17', tens, tensItem)).not.toMatchObject({ match: 'early_final' });
  expect(readChildUtterance('11大于17', tens, tensItem)).not.toMatchObject({ match: 'step' });
  expect(reason('11大于17')?.reason).not.toBe('early_right');
  expect(readChildUtterance('11小于17', askingCmp, tensItem)).toMatchObject({ match: 'step' });
  expect(readChildUtterance('<', askingCmp, tensItem)).toMatchObject({ match: 'step' });
});

it('STEP: a date or clock extract is not a maths answer, while a counted quantity is', { meta: { guards: ['R367.161'] } }, () => {
  const state = startTalk(math, planOf(calc)).state;
  const bound = ['下午2时', '我在2号写的', '我在2日写的', '我在2月写的', '我在2年写的', "我觉得是2 o'clock", '我觉得是2 o clock', '2时', '2号那天'];
  expect(bound.filter((raw) => recoverReply(state, raw, '2') !== null)).toEqual([]);
  expect(recoverReply(state, '我写的是2个', '2')).toMatchObject({ match: 'step' });
  expect(recoverReply(state, '我写在纸上了，2只', '2')).toMatchObject({ match: 'step' });
});
