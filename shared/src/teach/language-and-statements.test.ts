import { expect, it } from 'vitest';
import { checkSpokenLine, planProblems, type TeachItem, type TeachPlan } from './index';

const mathItem: TeachItem = {
  id: 'm1', kind: 'math_zh', question: '13 - 8 = □', studentAnswer: '6', correctAnswer: '5',
  check: { kind: 'arith', expr: '13-8' },
};

const cmpItem: TeachItem = {
  id: 'cmp', kind: 'math_zh', question: '11 ○ 17', studentAnswer: '>', correctAnswer: '<',
  check: { kind: 'compare', left: '11', right: '17' },
};

const enItem: TeachItem = {
  id: 'e1', kind: 'english', question: 'Tom ___ happy. (is / are)', options: ['is', 'are'],
  studentAnswer: 'are', correctAnswer: 'is',
};

const enPlan: TeachPlan = {
  whyWrong: 'Tom is one person.',
  noteFits: false,
  noteId: null,
  steps: [
    {
      goal: 'count people',
      question: 'Is Tom one person or many?',
      questionZh: 'Tom 是一个人还是很多人？',
      check: { kind: 'accepted', accepted: ['one', 'one person', '一个人'], wrong: ['many', '很多人'] },
      hint: 'Is Tom one boy or many boys?',
      hintZh: 'Tom 是一个男孩还是很多男孩？',
      hintCheck: { kind: 'accepted', accepted: ['one', 'one boy', '一个', '一个男孩'], wrong: ['many', '很多'] },
      together: 'Tom is one person.',
      togetherZh: 'Tom 是一个人。',
    },
    {
      goal: 'pick verb',
      question: 'For one person, do we use is or are?',
      questionZh: '一个人用 is 还是 are？',
      check: { kind: 'accepted', accepted: ['is'], wrong: ['are'] },
      hint: 'Which word fits one person: is or are?',
      hintZh: '一个人用哪个词：is 还是 are？',
      hintCheck: { kind: 'accepted', accepted: ['is'], wrong: ['are'] },
      together: 'We use is.',
      togetherZh: '我们用 is。',
    },
  ],
  closingQuestion: 'Which word helped you know?',
};

const guard = (text: string, item: TeachItem, extra = {}) =>
  checkSpokenLine(text, {
    item, isLastStep: false, answerRevealed: false, noteState: 'none',
    understandingDone: true, language: item.kind === 'english' ? 'en' : 'zh',
    ...(item.id === 'm1' ? { numberSources: ['3 8 10 13'] } : {}), ...extra,
  });

it('PLAN: English steps, closing question, and English speech forbid Chinese except note title or worksheet Chinese', { meta: { guards: ['R368.1'] } }, () => {
  expect(planProblems(enPlan, enItem)).toEqual([]);
  const zhHint = { ...enPlan, steps: [{ ...enPlan.steps[0]!, hint: '看看 Tom，是一个人吗？' }, enPlan.steps[1]!] };
  const zhLater = { ...enPlan, steps: [enPlan.steps[0]!, { ...enPlan.steps[1]!, question: '一个人用 is 还是 are？' }] };
  const zhTogether = { ...enPlan, steps: [{ ...enPlan.steps[0]!, together: 'Tom 是一个人。' }, enPlan.steps[1]!] };
  const zhClosing = { ...enPlan, closingQuestion: '你是看哪个词知道的？' };
  for (const bad of [zhHint, zhLater, zhTogether, zhClosing]) expect(planProblems(bad, enItem)).not.toEqual([]);
  expect(guard('不对哦，再看看。Is Tom one person or many?', enItem)).not.toEqual([]);
  expect(guard('Tom 是一个人的名字，这里是一个人还是很多人？', enItem)).not.toEqual([]);
  const withZhWord = { ...enItem, question: '"你好" means ___? (hello / bye)', options: ['hello', 'bye'], studentAnswer: 'bye', correctAnswer: 'hello' };
  expect(guard('Look at "你好". Is it a greeting or a goodbye?', withZhWord)).toEqual([]);
  const withZhNote = { ...enItem, note: { id: 9, topic: '一般现在时', state: 'learned' as const, note: '' } };
  expect(guard('Remember "一般现在时". Is Tom one person or many?', withZhNote, { noteState: 'learned', numberSources: ['one'] })).toEqual([]);
});

it('PLAN: statement checks inspect every clause including question leads, clauses before 还是/or, and 十位', { meta: { guards: ['R368.2'] } }, () => {
  const bad = [
    [mathItem, '13 的个位是 8，3 够减 8 吗？'],
    [mathItem, '13 的十位是 3，3 够减 8 吗？'],
    [mathItem, '13 的十位是 3。3 够减 8 吗？'],
    [mathItem, '13 的个位是 8，3 比 8 大，还是比 8 小？'],
    [mathItem, '13 的十位是 3，所以 3 比 8 大，还是小？'],
    [cmpItem, '11 的十位是 2，11 和 17 一样吗？'],
    [cmpItem, '11 和 17 的十位都是 2，相同吗？'],
    [cmpItem, '11 的左边是 2，17 的左边是 1，相同吗？'],
    [mathItem, '10 - 8 = 3, is that bigger or smaller than 3?'],
    [mathItem, '13 has 1 ten and 4 ones, right?'],
  ] as const;
  for (const [item, line] of bad) expect(guard(line, item).join(' '), line).toMatch(/calculation|number statement/);
  expect(guard('13 的十位是 1，个位是 3，3 够减 8 吗？', mathItem)).toEqual([]);
  expect(guard('3 比 8 大，还是比 8 小？', mathItem)).toEqual([]);
  expect(guard('11 和 17 的十位都是 1，相同吗？', cmpItem)).toEqual([]);
  const soundClauses = [
    [mathItem, '8 和 2 凑成 10 以后，再加上剩下的 3，一共是多少？', { numberSources: ['2 3 8 10'] }],
    [mathItem, '10 减 8，再加 3，等于几？', { numberSources: ['3 8 10'] }],
    [mathItem, '第 1 步算 10 减 8，得几？', { numberSources: ['8 10'] }],
    [mathItem, '3 和 5 比，哪个数小？', { numberSources: ['3 5'] }],
    [{ id: 'm3', kind: 'math_zh' as const, question: '小红有 10 块积木，小蓝有 4 块积木，小红给小蓝几块两人一样多？', studentAnswer: '6', correctAnswer: '3' }, '10 比 4 多 6 个，6 分成两份是几？', { numberSources: ['2 4 6 10'] }],
    [{ id: 'm3', kind: 'math_zh' as const, question: '小红有 10 块积木，小蓝有 4 块积木，小红给小蓝几块两人一样多？', studentAnswer: '6', correctAnswer: '3' }, '把 6 块分成一样多的两份，每份是几块？', { numberSources: ['2 6'] }],
    [{ id: 'm3', kind: 'math_zh' as const, question: '小红有 10 块积木，小蓝有 4 块积木，小红给小蓝几块两人一样多？', studentAnswer: '6', correctAnswer: '3' }, '用 6 个圆点，左边放一个、右边放一个，一直分完，每边有几个圆点？', { numberSources: ['1 6'] }],
  ] as const;
  for (const [item, line, extra] of soundClauses) expect(guard(line, item, extra), line).toEqual([]);
});

it('PLAN: non-quantity Chinese number words and true place-value digits are accepted', { meta: { guards: ['R368.3'] } }, () => {
  const sound = [
    [mathItem, '没关系，我们再算一算。3 够减 8 吗？'],
    [mathItem, '把 13 分一分。3 够减 8 吗？'],
    [mathItem, '伸出手指弯一弯。3 够减 8 吗？'],
    [mathItem, '等一会儿再看。3 够减 8 吗？'],
    [mathItem, '慢一点，想一下。3 够减 8 吗？'],
    [mathItem, '我们一起来数。3 够减 8 吗？'],
    [mathItem, '个位就是两位数右边的那个数字。13 的个位是 3，3 够减 8 吗？'],
    [cmpItem, '十位就是两位数最左边的那一位。11 和 17 的十位一样吗？'],
    [cmpItem, '11 和 17 左边都是 1 哦。看最左边的数，相同吗？'],
    [cmpItem, '你看 11 的左边是 1，17 的左边也是 1。它们相同吗？'],
    [mathItem, '你写得很棒，十分认真。3 够减 8 吗？'],
    [{ id: 'c1', kind: 'chinese' as const, question: '“林”是什么结构？', options: ['左右结构', '上下结构'], studentAnswer: '上下结构', correctAnswer: '左右结构' }, '把“林”分成两半，左边是什么字？'],
    [{ id: 'c1', kind: 'chinese' as const, question: '“林”是什么结构？', options: ['左右结构', '上下结构'], studentAnswer: '上下结构', correctAnswer: '左右结构' }, '看两边和两旁，左边是什么字？'],
  ] as const;
  for (const [item, line] of sound) expect(guard(line, item), line).toEqual([]);
});

it('PLAN: printed options still block parts said in order and worksheet-given excuses stay inside their clause', { meta: { guards: ['R368.4'] } }, () => {
  const c1: TeachItem = {
    id: 'c1', kind: 'chinese', question: '“林”是什么结构？',
    options: ['左右结构', '上下结构'], studentAnswer: '上下结构', correctAnswer: '左右结构',
  };
  expect(guard('左、右、结、构听过吗，“林”的左边是什么字？', c1)).not.toEqual([]);
  expect(guard('选左右结构还是上下结构？', c1)).toEqual([]);

  const tenMinusFive: TeachItem = {
    id: 'm10', kind: 'math_zh', question: '10 - 5 = □', studentAnswer: '4', correctAnswer: '5',
    check: { kind: 'arith', expr: '10-5' },
  };
  expect(guard('弯下 5 根后，剩下的正好也是 5 根，用加还是减？', tenMinusFive)).not.toEqual([]);
  expect(guard('弯下 5 根后，还剩几根？', tenMinusFive)).toEqual([]);
});
