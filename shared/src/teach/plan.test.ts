import { describe, expect, it } from 'vitest';
import { planProblems, checkSpokenLine, hasFalseEquation, leaksFinalAnswer, splitSentences, translatesWholeEnglishQuestion, type TeachItem, type TeachPlan } from './index';

const mathZhItem: TeachItem = {
  id: 'm1', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5',
  check: { kind: 'arith', expr: '13-8' }, note: { id: 1, topic: '破十法', state: 'learned', note: '十几减几，先从10里减' },
};

const validMathPlan: TeachPlan = {
  whyWrong: '6 加 8 是 14，不是 13。', noteFits: true, noteId: 1,
  steps: [
    { goal: '看个位够不够减', question: '13 的个位是 3，3 够减 8 吗？', hintCheck: { kind: 'calc', expr: '8', expected: 8 }, check: { kind: 'accepted', accepted: ['不够', '不能', '不行'], wrong: ['够'] }, hint: '比一比 3 和 8 哪个大？', together: '3 比 8 小，所以不够减。' },
    { goal: '用破十法拆分 13', question: '我们学过破十法，13 可以分成 10 和几？', hintCheck: { kind: 'calc', expr: '13-10', expected: 3 }, check: { kind: 'calc', expr: '13-10', expected: 3 }, hint: '1 个十加几个一是 13？', together: '13 可以分成 10 和 3。' },
    { goal: '先从 10 里减 8', question: '先从 10 里拿走 8，还剩几个？', hintCheck: { kind: 'calc', expr: '10-8', expected: 2 }, check: { kind: 'calc', expr: '10-8', expected: 2 }, hint: '伸出 10 根手指，弯下 8 根还剩几根？', together: '10 − 8 = 2，还剩 2 个。' },
    { goal: '合起来得到答案', question: '刚才还有 3 个没动，合起来是几个？', hintCheck: { kind: 'calc', expr: '2+3', expected: 5 }, check: { kind: 'calc', expr: '2+3', expected: 5 }, hint: '把 2 和 3 加起来是多少？', together: '2 + 3 = 5，答案是 5。' },
  ],
  closingQuestion: '你是先从哪个数里减的？',
};

const mathEnItem: TeachItem = {
  id: 'me1', kind: 'math_en', question: 'There are 13 birds. 5 fly away. How many are left?', studentAnswer: '18', correctAnswer: '8',
  check: { kind: 'arith', expr: '13-5' },
};

const validMathEnPlan: TeachPlan = {
  whyWrong: '你把 13 和 5 加起来了，可是题目说飞走了。', noteFits: false, noteId: null,
  steps: [
    { goal: '理解关键词', question: '先看两个词：fly away 是“飞走”，left 是“剩下”，鸟变多了还是变少了？', hintCheck: { kind: 'accepted', accepted: ['是'], wrong: ['不是'] }, check: { kind: 'accepted', accepted: ['变少了', '少了', '变少'], wrong: ['变多了', '多了', '变多'] }, hint: '飞走就是不在了，会更少吗？', together: '飞走了，鸟变少了。' },
    { goal: '决定加减法', question: '变少了，要用加法还是减法？', hintCheck: { kind: 'accepted', accepted: ['是'], wrong: ['不是'] }, check: { kind: 'accepted', accepted: ['减法', '减'], wrong: ['加法', '加'] }, hint: '拿走一些应该用减法吗？', together: '飞走了，用减法。' },
    { goal: '计算结果', question: '13 减 5 等于几？', hintCheck: { kind: 'calc', expr: '13-5', expected: 8 }, check: { kind: 'calc', expr: '13-5', expected: 8 }, hint: '先从 10 里减 5 得 5，再加 3 是多少？', together: '13 − 5 = 8，还剩 8 只。' },
  ],
  closingQuestion: '哪个词告诉你用减法的？',
};

const enItem: TeachItem = { id: 'e1', kind: 'english', question: 'Tom ___ happy. (is / are)', options: ['is', 'are'], studentAnswer: 'are', correctAnswer: 'is' };
const missingZhPlan: TeachPlan = {
  whyWrong: 'Tom 是一个人。', noteFits: false, noteId: null,
  steps: [
    { goal: 'count', question: 'Is Tom one person or many?', hintCheck: { kind: 'accepted', accepted: ['one'], wrong: ['many'] }, check: { kind: 'accepted', accepted: ['one'], wrong: ['many'] }, hint: 'Is Tom one boy?', together: 'Tom is one person.' },
    { goal: 'choose', question: 'For one person, is or are?', hintCheck: { kind: 'accepted', accepted: ['is'], wrong: ['are'] }, check: { kind: 'accepted', accepted: ['is'], wrong: ['are'] }, hint: 'One uses is?', together: 'We use is.' },
  ],
  closingQuestion: '你是看哪个词知道的？',
};

const withStep1Hint = (hint: string): TeachPlan => ({ ...validMathPlan, steps: validMathPlan.steps.map((s, i) => (i === 1 ? { ...s, hint } : s)) });
const withStep0Q = (question: string): TeachPlan => ({ ...validMathPlan, steps: validMathPlan.steps.map((s, i) => (i === 0 ? { ...s, question } : s)) });

describe('planProblems', () => {
  it('accepts a valid maths plan with a learned note', () => {
    expect(planProblems(validMathPlan, mathZhItem)).toEqual([]);
    expect(planProblems(validMathEnPlan, mathEnItem)).toEqual([]);
  });

  it('PLAN: rejects a plan with a false calculation including Chinese digits', { meta: { guards: ['R365.6'] } }, () => {
    const badEq: TeachPlan = { ...validMathPlan, whyWrong: '13 - 8 = 6 是对的吗？', steps: validMathPlan.steps.map((s, i) => (i === 2 ? { ...s, together: '十减八等于三，还剩 3 个。' } : s)) };
    const badCalc: TeachPlan = { ...validMathPlan, steps: validMathPlan.steps.map((s, i) => (i === 2 ? { ...s, check: { kind: 'calc', expr: '10-8', expected: 3 } } : s)) };
    expect(planProblems(badEq, mathZhItem).some((p) => /false calculation|calculation/i.test(p))).toBe(true);
    expect(planProblems(badCalc, mathZhItem).some((p) => /calculation|expected/i.test(p))).toBe(true);
    expect([hasFalseEquation('10 - 8 = 3'), hasFalseEquation('十减八等于三'), hasFalseEquation('10 - 8 = 2')]).toEqual([true, true, false]);
  });

  it('PLAN: rejects a plan whose last step does not give the right answer', { meta: { guards: ['R365.7'] } }, () => {
    const wrongEnd: TeachPlan = { ...validMathPlan, steps: validMathPlan.steps.map((s, i) => (i === 3 ? { ...s, check: { kind: 'calc', expr: '2+4', expected: 6 } } : s)) };
    expect(planProblems(wrongEnd, mathZhItem).some((p) => /last step/i.test(p))).toBe(true);
  });

  it('PLAN: rejects an earlier step or hint that leaks the final answer in digits, Chinese or as a sum', { meta: { guards: ['R365.8'] } }, () => {
    ['答案是 5。', '最后还剩五个。', '等一下算 2 + 3 就知道了。', '其实就是二加三。'].forEach((hint) => {
      expect(planProblems(withStep1Hint(hint), mathZhItem).some((p) => /early|answer|leak/i.test(p))).toBe(true);
    });
    expect([leaksFinalAnswer('还剩五个', mathZhItem), leaksFinalAnswer('算 2 + 3', mathZhItem), leaksFinalAnswer('13 - 8', mathZhItem)]).toEqual([true, true, false]);
  });

  it('PLAN: rejects invalid step count, wrong question count, or 我们学过 without a learned note', { meta: { guards: ['R365.9'] } }, () => {
    const reviewItem: TeachItem = { ...mathZhItem, note: { id: 1, topic: '破十法', state: 'review', note: '先从10里减' } };
    const noNoteItem: TeachItem = { ...mathZhItem, note: undefined };
    const unfitPlan: TeachPlan = { ...validMathPlan, noteFits: false, noteId: null };
    expect(planProblems({ ...validMathPlan, steps: validMathPlan.steps.slice(0, 1) }, mathZhItem).some((p) => /2 to 5/i.test(p))).toBe(true);
    expect(planProblems(withStep0Q('3 够吗？为什么？'), mathZhItem).some((p) => /question/i.test(p))).toBe(true);
    expect(planProblems(withStep0Q('3 不够减 8。'), mathZhItem).some((p) => /question/i.test(p))).toBe(true);
    expect([planProblems(validMathPlan, reviewItem), planProblems(unfitPlan, mathZhItem), planProblems(unfitPlan, noNoteItem)].every((ps) => ps.some((p) => /我们学过/.test(p)))).toBe(true);
  });

  it('PLAN: maths in English uses key words first and never translates the whole question', { meta: { guards: ['R365.10'] } }, () => {
    const translated: TeachPlan = { ...validMathEnPlan, steps: validMathEnPlan.steps.map((s, i) => (i === 0 ? { ...s, question: '有 13 只鸟，飞走了 5 只，还剩几只鸟？用加法还是减法？' } : s)) };
    const noKeyWord: TeachPlan = { ...validMathEnPlan, steps: validMathEnPlan.steps.map((s, i) => (i === 0 ? { ...s, question: '鸟变多了还是变少了？' } : s)) };
    expect([translatesWholeEnglishQuestion('有 13 只鸟，飞走了 5 只，还剩几只鸟？', mathEnItem), translatesWholeEnglishQuestion('有十三只鸟，飞走了五只，还剩几只鸟？', mathEnItem), translatesWholeEnglishQuestion('先看 fly away 是“飞走”，鸟变多了还是变少了？', mathEnItem)]).toEqual([true, true, false]);
    expect(planProblems(translated, mathEnItem).some((p) => /translat/i.test(p))).toBe(true);
    expect(planProblems(noKeyWord, mathEnItem).some((p) => /key word/i.test(p))).toBe(true);
  });

  it('FIND: checkSpokenLine enforces two short sentences, one question, true math and no early answer', { meta: { guards: ['R365.27'] } }, () => {
    const ctx = { item: mathZhItem, isLastStep: false, answerRevealed: false, noteState: 'none' as const, understandingDone: true };
    expect(checkSpokenLine('好呀。13 可以分成 10 和几？', { ...ctx, currentStep: validMathPlan.steps[1] })).toEqual([]);
    expect(['第一句。第二句。第三句？', '没有问号的一句话。', '是 3 吗？还是 4 呢？', '10 − 8 = 3。还剩几？', '答案是 5。懂了吗？', '我们学过破十法。13 分成 10 和几？'].every((line) => checkSpokenLine(line, ctx).length > 0)).toBe(true);
  });

  it('PLAN: validates every engine-built spoken line, requires hint questions and English Zh fields', { meta: { guards: ['R365.44'] } }, () => {
    const noHintQ: TeachPlan = { ...validMathPlan, steps: validMathPlan.steps.map((s, i) => (i === 0 ? { ...s, hint: '3 比 8 小。' } : s)) };
    expect(planProblems(noHintQ, mathZhItem).some((p) => /hint|question/i.test(p))).toBe(true);
    const twoSentQ: TeachPlan = { ...validMathPlan, steps: validMathPlan.steps.map((s, i) => (i === 1 ? { ...s, question: '先看十位。我们学过破十法。13 分成 10 和几？' } : s)) };
    expect(planProblems(twoSentQ, mathZhItem).some((p) => /sentence/i.test(p))).toBe(true);
    const probs = planProblems(missingZhPlan, enItem);
    expect([probs.some((p) => /questionZh/i.test(p)), probs.some((p) => /hintZh/i.test(p)), probs.some((p) => /togetherZh/i.test(p))]).toEqual([true, true, true]);
    expect([splitSentences('You chose "are". Look at "Tom". Is Tom one?').length, splitSentences('1.5 + 2.5 = 4.').length]).toEqual([3, 1]);
  });

  it('PLAN: learned note must name its topic and noteId must match the given note', { meta: { guards: ['R365.45'] } }, () => {
    const noTopicPlan: TeachPlan = { ...validMathPlan, steps: validMathPlan.steps.map((s) => ({ ...s, question: s.question.replace('我们学过破十法，', '') })) };
    expect(planProblems(noTopicPlan, mathZhItem).some((p) => /破十法|topic|我们学过/i.test(p))).toBe(true);
    expect(planProblems({ ...validMathPlan, noteFits: true, noteId: 99 }, mathZhItem).some((p) => /noteId/i.test(p))).toBe(true);
    expect(planProblems({ ...validMathPlan, noteFits: true, noteId: 1 }, { ...mathZhItem, note: undefined }).some((p) => /noteId/i.test(p))).toBe(true);
  });
});

it('PLAN: checks full expressions on both sides and every link of an equality chain', { meta: { guards: ['R365.57'] } }, () => {
  const recorded = '6 = 3 + 3，每份 3 块。小红给小蓝 3 块后，10 - 3 = 7，4 + 3 = 7，两人一样多啦，你真棒！';
  expect(hasFalseEquation(recorded)).toBe(false);
  expect(hasFalseEquation('6 = 3 + 3 = 9 - 3。')).toBe(false);
  expect(hasFalseEquation('6 = 3 + 3 = 9 - 2。')).toBe(true);
  expect(hasFalseEquation('6 = 3 + 2。')).toBe(true);
  expect(hasFalseEquation('6 = 3 + 3，10 - 3 = 8。')).toBe(true);
});

it('PLAN: quoted English punctuation does not add a question but a second direct question does', { meta: { guards: ['R365.58'] } }, () => {
  const item: TeachItem = { id: 'e3', kind: 'english', question: '___ are two pens.', studentAnswer: 'This', correctAnswer: 'These' };
  const ctx = { item, isLastStep: true, answerRevealed: false, noteState: 'none' as const, understandingDone: true };
  expect(checkSpokenLine('看这句“Are these pens?”。这里有几支笔？', ctx)).toEqual([]);
  expect(checkSpokenLine('two pens 就是两个 pens，对吗？很多东西要用 This 还是 These？', ctx)).toContain('expected exactly 1 question, got 2');
});

it('PLAN: together must contain only one statement and no direct question', { meta: { guards: ['R365.62'] } }, () => {
  const step = { ...validMathPlan.steps[0]!, together: '不够减？' };
  const problems = planProblems({ ...validMathPlan, steps: [step, ...validMathPlan.steps.slice(1)] }, mathZhItem);
  expect(problems).toContain('step 1: together must be one statement without a question');
});

it('PLAN: recognizes a learned-note claim in natural wording with the same meaning', { meta: { guards: ['R365.64'] } }, () => {
  const recorded = '我们用学过的‘凑十法’，8 再添上几个就到 10？';
  const note = { id: 2, topic: '凑十法', state: 'learned' as const, note: '凑到 10' };
  const item: TeachItem = { id: 'm2', kind: 'math_zh', question: '8 + 5 = □', studentAnswer: '12', correctAnswer: '13', note };
  const plan: TeachPlan = {
    whyWrong: '漏算了 1 个。', noteFits: true, noteId: note.id, closingQuestion: '先凑成了几？',
    steps: [
      { goal: '凑十', question: recorded, hintCheck: { kind: 'calc', expr: '10-8', expected: 2 }, check: { kind: 'calc', expr: '10-8', expected: 2 }, hint: '8 再添几个是 10？', together: '添上 2 个就是 10。' },
      { goal: '相加', question: '10 再加 3 一共是几？', hintCheck: { kind: 'calc', expr: '10+3', expected: 13 }, check: { kind: 'calc', expr: '10+3', expected: 13 }, hint: '从 10 往后数 3 个是几？', together: '10 + 3 = 13。' },
    ],
  };
  expect(planProblems(plan, item)).toEqual([]);
  const review = { ...item, note: { ...note, state: 'review' as const } };
  expect(planProblems(plan, review)).toContain('plan says 我们学过 without a learned note');
});
