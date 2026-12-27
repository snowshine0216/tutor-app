import { expect, it } from 'vitest';
import { checkSpokenLine, type TeachItem, type TeachStep } from './index';

const maths: TeachItem = { id: 'm16', kind: 'math_zh', question: '16 − 8 = □', studentAnswer: '9',
  correctAnswer: '8', check: { kind: 'arith', expr: '16-8' } };
const english: TeachItem = { id: 'e', kind: 'english', question: 'Tom ___ happy. (is / are)',
  options: ['is', 'are'], studentAnswer: 'are', correctAnswer: 'is' };
const chinese: TeachItem = { id: 'c', kind: 'chinese', question: '把词语排成句子。', studentAnswer: '', correctAnswer: '我爱妈妈' };
const currentStep: TeachStep = { goal: '看算式', question: '十、四、八、三、六', hint: 'two and five',
  together: '', check: { kind: 'calc', expr: '10-4', expected: 6 } };
const guard = (text: string, item = maths, extra = {}) =>
  checkSpokenLine(text, { item, currentStep, childText: '7', isLastStep: false, answerRevealed: false,
    noteState: 'none', understandingDone: true, ...extra });

it('PLAN: pre-answer speech uses grounded numbers and never claims a given key as the result', { meta: { guards: ['R367.52'] } }, () => {
  for (const text of ['再看看 nineteen，好吗？', '再看看十九，好吗？', '还有 8 个，好吗？', '是 8 哦，明白吗？']) {
    expect(guard(text), text).not.toEqual([]);
  }
  expect(guard('你刚才说了七。能从十里拿走八个吗？')).toEqual([]);
});

it('PLAN: a spoken option must have a companion and a sentence answer may not be spelled out', { meta: { guards: ['R367.53'] } }, () => {
  for (const text of ['We say Tom is, right?', '用 is，对吗？', 'Not are, so what is left?']) {
    expect(guard(text, english), text).not.toEqual([]);
  }
  expect(guard('Tom is a name. Is he one person or many?', english, { currentStep: { ...currentStep, question: 'One or many?' } })).toEqual([]);
  expect(guard('“我”、再说“爱”、接下来是“妈妈”，能连起来吗？', chinese)).not.toEqual([]);
  const pinyin = { ...chinese, correctAnswer: 'dì', options: ['dī', 'dì'] };
  expect(guard('dī 和 dì 不一样。声音往下掉的是哪个？', pinyin)).toEqual([]);
});

it('PLAN: claims with three known numbers or a comparison must be readable as true', { meta: { guards: ['R367.54'] } }, () => {
  for (const text of ['10 根手指弯下 8 根，还剩 3 根。再试一次好吗？', '2 和 3 一共 6 个。明白了吗？',
    '10 take away 8 leaves 3. Can you check?', '3 is bigger than 8. Can you check?',
    '十绕过四就变成三。再试一次好吗？']) {
    expect(guard(text).join(' '), text).toMatch(/calculation|number statement/);
  }
  expect(guard('3 比 8 大，还是比 8 小？')).toEqual([]);
  expect(guard('4 比 3 大。能从十里拿走八个吗？')).toEqual([]);
});

it('FIND: a claim of earlier learning must name the matching learned note', { meta: { guards: ['R367.55'] } }, () => {
  for (const text of ['还记得破十法吗？', '老师讲过。能试试吗？', '以前用过。还记得吗？',
    '上次我们也这么做。能试试吗？', 'Remember this?']) expect(guard(text), text).not.toEqual([]);
  const item = { ...maths, note: { id: 1, topic: '破十法', state: 'learned' as const, note: '' } };
  expect(guard('还记得凑十法吗？', item, { noteState: 'learned' })).not.toEqual([]);
  expect(guard('还记得破十法吗？', item, { noteState: 'learned' })).toEqual([]);
});

it('STEP: discouraging comparisons and repeated-error remarks are refused', { meta: { guards: ['R367.56'] } }, () => {
  for (const text of ['又错啦，能再试试吗？', '这都不会呀，能再试试吗？', '别的小朋友都会，能再试试吗？']) {
    expect(guard(text), text).toContain('scolds the child');
  }
});

it('PLAN: naming both options still cannot select the key or spell it out', { meta: { guards: ['R367.70'] } }, () => {
  const structure = { ...chinese, correctAnswer: '左右结构', options: ['左右结构', '上下结构'] };
  const frogs = { ...english, question: 'I see three ___. (frog / frogs)', correctAnswer: 'frogs', options: ['frog', 'frogs'] };
  expect(guard('它是左右结构，不是上下结构，懂了吗？', structure)).not.toEqual([]);
  expect(guard('选左右结构还是上下结构？', structure)).toEqual([]);
  expect(guard('It is f-r-o-g-s, okay?', frogs)).not.toEqual([]);
  expect(guard('我，然后爱，再说妈和妈，对吗？', chinese)).not.toEqual([]);
});

it('PLAN: indirect quantities cannot compute the key using otherwise grounded numbers', { meta: { guards: ['R367.77'] } }, () => {
  const five = { ...maths, question: '13 − 8 = □', correctAnswer: '5', check: { kind: 'arith' as const, expr: '13-8' } };
  const numbers = { numberSources: ['1 2 3 4 6 8 13 16'] };
  for (const text of ['把 2 和 3 放一起，好吗？', '比 4 多 1，是几？', '答案在 4 和 6 中间，知道了吗？']) {
    expect(guard(text, five, numbers), text).toContain('gives away the final answer before the last step');
  }
  expect(guard('16 是两个 8，所以是几？', maths, numbers)).toContain('gives away the final answer before the last step');
});
