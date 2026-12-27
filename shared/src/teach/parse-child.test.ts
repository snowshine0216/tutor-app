import { describe, expect, it } from 'vitest';
import { readChildUtterance, type TeachItem, type TeachStep } from './index';

const stepCalc: TeachStep = {
  goal: '算 10 - 8',
  question: '从 10 里拿走 8，还剩几个？',
  check: { kind: 'calc', expr: '10-8', expected: 2 },
  hint: '伸出 10 根手指。',
  together: '10 - 8 = 2。',
};

const stepFinal: TeachStep = {
  goal: '合起来',
  question: '还剩几个？',
  check: { kind: 'calc', expr: '2+3', expected: 5 },
  hint: '把 2 和 3 合起来。',
  together: '2 + 3 = 5。',
};

const stepOp: TeachStep = {
  goal: '选算法',
  question: '用加法还是减法？',
  check: { kind: 'accepted', accepted: ['减法', '减'] },
  hint: '飞走了会变少。',
  together: '用减法。',
};

const stepEn: TeachStep = {
  goal: 'choose is or are',
  question: 'Do we use "is" or "are"?',
  check: { kind: 'accepted', accepted: ['is'] },
  hint: 'Tom is one person.',
  together: 'We use "is".',
};

const itemMath: TeachItem = {
  id: 'm1', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5', check: { kind: 'arith', expr: '13-8' },
};
const itemMathEn: TeachItem = {
  id: 'me1', kind: 'math_en', question: 'There are 13 birds. 5 fly away. How many are left?', studentAnswer: '18', correctAnswer: '8', check: { kind: 'arith', expr: '13-5' },
};
const itemEn: TeachItem = {
  id: 'e1', kind: 'english', question: 'Tom ___ happy.', options: ['is', 'are'], studentAnswer: 'are', correctAnswer: 'is',
};

const stepSplit: TeachStep = {
  goal: '拆 13', question: '13 分成 10 和几？', check: { kind: 'calc', expr: '13-10', expected: 3 }, hint: '10+3', together: '3',
};

const checkCounterexamples = () => {
  expect(readChildUtterance('不是 5', stepFinal, itemMath).kind).toBe('unclear');
  expect(readChildUtterance('我觉得是 3 不对是 2', stepCalc, itemMath).kind).toBe('unclear');
  expect(readChildUtterance('为什么不用 5 减？', stepFinal, itemMath).kind).toBe('question');
  expect(readChildUtterance('是不是 2 呀？', stepCalc, itemMath).kind).toBe('question');
  expect(readChildUtterance('是 5 吗', stepFinal, itemMath).kind).toBe('question');
  expect(readChildUtterance('it is is', stepEn, itemEn).kind).toBe('unclear');
  expect(readChildUtterance('is 还是 are', stepEn, itemEn).kind).toBe('unclear');
  expect(readChildUtterance('2', stepSplit, itemMath)).toEqual({ kind: 'answer', match: 'wrong', value: '2' });
};

describe('readChildUtterance', () => {
  it('STEP: reads Chinese and Arabic numerals, spoken forms, fillers and guards against false right/wrong', { meta: { guards: ['R365.26'] } }, () => {
    expect(readChildUtterance('嗯，我觉得应该是 2 个吧', stepCalc, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '2' });
    expect(readChildUtterance('两个', stepCalc, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '2' });
    expect(readChildUtterance('等于二', stepCalc, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '2' });
    expect(readChildUtterance('减法。13 减 5。', stepOp, itemMathEn)).toEqual({ kind: 'answer', match: 'step', value: '减法' });
    expect(readChildUtterance('3', stepCalc, itemMath)).toEqual({ kind: 'answer', match: 'wrong', value: '3' });
    expect(readChildUtterance('五', stepCalc, itemMath)).toEqual({ kind: 'answer', match: 'early_final', value: '5' });
    expect(readChildUtterance('is!', stepEn, itemEn)).toEqual({ kind: 'answer', match: 'step', value: 'is' });
    expect(readChildUtterance('are', stepEn, itemEn)).toEqual({ kind: 'answer', match: 'wrong', value: 'are' });
    checkCounterexamples();
  });

  it('classifies stop, dont_know, ack_only, question, and off_topic', () => {
    expect(readChildUtterance('不想听了', stepCalc, itemMath).kind).toBe('stop');
    expect(readChildUtterance('结束', stepCalc, itemMath).kind).toBe('stop');
    expect(readChildUtterance('不知道', stepCalc, itemMath).kind).toBe('dont_know');
    expect(readChildUtterance('听不懂', stepEn, itemEn).kind).toBe('dont_understand');
    expect(readChildUtterance('嗯', stepCalc, itemMath).kind).toBe('ack_only');
    expect(readChildUtterance('懂了', stepCalc, itemMath).kind).toBe('ack_only');
    expect(readChildUtterance('为什么不用 3 减？', stepCalc, itemMath).kind).toBe('question');
    expect(readChildUtterance('我想去看动画片', stepCalc, itemMath).kind).toBe('off_topic');
  });

  it('STEP: negated word containing an accepted token is never counted right', { meta: { guards: ['R365.31'] } }, () => {
    const enough: TeachStep = { goal: '够不够', question: '3 够减 8 吗？', check: { kind: 'accepted', accepted: ['够'], wrong: ['不够'] }, hint: '3 比 8 小吗？', together: '不够。' };
    const more: TeachStep = { goal: '多不多', question: '鸟变多了吗？', check: { kind: 'accepted', accepted: ['多'], wrong: ['不多'] }, hint: '飞走了会变多吗？', together: '不多。' };
    const yesZh: TeachStep = { goal: '是不是', question: '这是左右结构吗？', check: { kind: 'accepted', accepted: ['是'], wrong: ['不是'] }, hint: '左边是木吗？', together: '是。' };
    expect(readChildUtterance('不够', enough, itemMath)).not.toEqual(expect.objectContaining({ match: 'step' }));
    expect(readChildUtterance('不够', enough, itemMath)).toEqual({ kind: 'answer', match: 'wrong', value: '不够' });
    expect(readChildUtterance('不多', more, itemMathEn)).not.toEqual(expect.objectContaining({ match: 'step' }));
    expect(readChildUtterance('不是', yesZh, itemMath)).not.toEqual(expect.objectContaining({ match: 'step' }));
    const enoughNoWrong: TeachStep = { ...enough, check: { kind: 'accepted', accepted: ['够'] } };
    expect(readChildUtterance('不够', enoughNoWrong, itemMath)).toEqual({ kind: 'unclear', text: '不够' });
  });

  it('STEP: exact accepted answer wins before negation, ack, off-topic and question rules', { meta: { guards: ['R365.32'] } }, () => {
    const stepNo: TeachStep = { goal: '是不是', question: '3 是不是比 8 大？', check: { kind: 'accepted', accepted: ['不是'] }, hint: '比一比？', together: '不是。' };
    const stepYes: TeachStep = { goal: '是不是', question: 'Tom 是一个人吗？', check: { kind: 'accepted', accepted: ['是'] }, hint: 'Tom 是男孩吗？', together: '是。' };
    const stepYesEn: TeachStep = { goal: 'yes or no', question: 'Is Tom one boy?', check: { kind: 'accepted', accepted: ['yes'] }, hint: 'One boy?', together: 'Yes.' };
    const stepBig: TeachStep = { goal: '比大小', question: '8 比 3 大还是小？', check: { kind: 'accepted', accepted: ['大'] }, hint: '哪边更多？', together: '大。' };
    const stepEnAckNoYn: TeachStep = { goal: '说一说', question: '13 分成 10 和什么？', check: { kind: 'accepted', accepted: ['嗯', '懂了'] }, hint: '10 和几？', together: '3。' };
    const stepEnAckYn: TeachStep = { goal: '是不是', question: '3 够减 8 吗？', check: { kind: 'accepted', accepted: ['嗯', '懂了'] }, hint: '比一比？', together: '不够。' };
    expect(readChildUtterance('不是', stepNo, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '不是' });
    expect(readChildUtterance('是', stepYes, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '是' });
    expect(readChildUtterance('yes', stepYesEn, itemEn)).toEqual({ kind: 'answer', match: 'step', value: 'yes' });
    expect(readChildUtterance('大', stepBig, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '大' });
    expect(readChildUtterance('嗯', stepEnAckNoYn, itemMath).kind).toBe('ack_only');
    expect(readChildUtterance('懂了', stepEnAckNoYn, itemMath).kind).toBe('ack_only');
    expect(readChildUtterance('嗯', stepEnAckYn, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '嗯' });
    expect(readChildUtterance('懂了', stepEnAckYn, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '懂了' });
  });

  it('STEP: strips whole filler words without eating real characters like 大, 可, 看, 是, 个', { meta: { guards: ['R365.33'] } }, () => {
    const stepCan: TeachStep = { goal: '能不能', question: '可以这样算吗？', check: { kind: 'accepted', accepted: ['可以'] }, hint: '试试看？', together: '可以。' };
    const stepLook: TeachStep = { goal: '动作', question: '先做什么？', check: { kind: 'accepted', accepted: ['看个位'] }, hint: '看哪一位？', together: '看个位。' };
    const stepGe: TeachStep = { goal: '单位', question: '量词是什么？', check: { kind: 'accepted', accepted: ['个'] }, hint: '一个两个的？', together: '个。' };
    const stepBig: TeachStep = { goal: '比大小', question: '8 和 3 比呢？', check: { kind: 'accepted', accepted: ['大一点'] }, hint: '哪个更大？', together: '大一点。' };
    expect(readChildUtterance('可以', stepCan, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '可以' });
    expect(readChildUtterance('看个位', stepLook, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '看个位' });
    expect(readChildUtterance('个', stepGe, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '个' });
    expect(readChildUtterance('大一点', stepBig, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '大一点' });
    expect(readChildUtterance('嗯，我觉得应该是 2 个吧', stepCalc, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '2' });
  });

  it('STEP: accepts true spoken or written equations matching expected number and rejects false ones', { meta: { guards: ['R365.34'] } }, () => {
    const stepTen: TeachStep = { goal: '凑十', question: '8 加 2 等于几？', check: { kind: 'calc', expr: '8+2', expected: 10 }, hint: '合起来是？', together: '10。' };
    expect(readChildUtterance('10减8等于2', stepCalc, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '2' });
    expect(readChildUtterance('10-8=2', stepCalc, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '2' });
    expect(readChildUtterance('八加二是十', stepTen, itemMath)).toEqual({ kind: 'answer', match: 'step', value: '10' });
    expect(readChildUtterance('10-8=3', stepCalc, itemMath)).not.toEqual(expect.objectContaining({ match: 'step' }));
    expect(readChildUtterance('八加二是十一', stepTen, itemMath)).not.toEqual(expect.objectContaining({ match: 'step' }));
    expect(readChildUtterance('10-8=2', stepTen, itemMath)).not.toEqual(expect.objectContaining({ match: 'step' }));
  });

  it('STEP: uses accepted wrong list and treats unknown short sentences as unclear', { meta: { guards: ['R365.35'] } }, () => {
    const stepDir: TeachStep = { goal: '理解关键词', question: '鸟变多了还是变少了？', check: { kind: 'accepted', accepted: ['变少了', '少了', '变少'], wrong: ['变多了', '多了', '变多'] }, hint: '飞走了会更少吗？', together: '变少了。' };
    expect(readChildUtterance('鸟飞走了', stepDir, itemMathEn)).toEqual({ kind: 'unclear', text: '鸟飞走了' });
    expect(readChildUtterance('变多了', stepDir, itemMathEn)).toEqual({ kind: 'answer', match: 'wrong', value: '变多了' });
    expect(readChildUtterance('I think is', stepEn, itemEn)).toEqual({ kind: 'answer', match: 'step', value: 'is' });
  });
});

it('STEP: understands ordered split answers, 得 equations and accepted 不够减', { meta: { guards: ['R365.60'] } }, () => {
  const split = { ...stepSplit, question: '13 可以分成 10 和几？' };
  expect(readChildUtterance('10和3', split, itemMath)).toMatchObject({ match: 'step', value: '3' });
  expect(readChildUtterance('可以分成10和3', split, itemMath)).toMatchObject({ match: 'step', value: '3' });
  expect(readChildUtterance('十三拆成十和三', { ...split, question: '十三拆成十和几？' }, itemMath)).toMatchObject({ match: 'step', value: '3' });
  const bilingual = { ...split, question: 'Split 13 into 10 and what?', questionZh: split.question };
  expect(readChildUtterance('10和3', bilingual, itemMathEn)).toMatchObject({ match: 'step', value: '3' });
  expect(readChildUtterance('十减八得二', stepCalc, itemMath)).toMatchObject({ match: 'step', value: '2' });
  const enough = { ...stepOp, check: { kind: 'accepted' as const, accepted: ['不够'], wrong: ['够'] } };
  expect(readChildUtterance('不够减', enough, itemMath)).toMatchObject({ match: 'step', value: '不够' });
  const cases = [['3和10', split], ['9和3', split], ['10和5', split], ['12分成10和3', split], ['10和3', stepCalc],
    ['十减八得三', stepCalc], ['八减十得二', stepCalc], ['不够减', { ...enough, check: { kind: 'accepted' as const, accepted: ['够'] } }]] as const;
  expect(cases.map(([text, step]) => readChildUtterance(text, step, itemMath))).not.toContainEqual(expect.objectContaining({ match: 'step' }));
  expect(cases.map(([text, step]) => readChildUtterance(text, step, itemMath))).not.toContainEqual(expect.objectContaining({ match: 'early_final' }));
});
