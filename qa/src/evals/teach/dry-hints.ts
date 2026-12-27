// Hand-authored hint checks for the final plans in teach recording 1.
import type { StepCheck, TeachStep } from '@tutor/shared';

const C = (expr: string, expected: number): StepCheck => ({ kind: 'calc', expr, expected });
const A = (accepted: string[], wrong: string[]): StepCheck => ({ kind: 'accepted', accepted, wrong });
export const recordedHintChecks: Readonly<Record<string, readonly StepCheck[]>> = {
  m1: [A(['小'], ['大']),C('13-10', 3),C('10-8', 2),C('2+3', 5)],
  m2: [C('10-8', 2),C('5-2', 3),C('10+3', 13)],
  m3: [C('10-4', 6),A(['两份', '2份'], ['1份']),C('6/2', 3)],
  m4: [A(['小'], ['大']),C('12-10', 2),C('10-4', 6),C('6+2', 8)],
  me1: [A(['fewer', '越来越少', '少'], ['more', '越来越多', '多']),A(['3'], ['5']),C('13-10', 3),C('10-5', 5),C('5+3', 8)],
  me2: [A(['给她', '给'], ['拿走']),C('10-7', 3),C('10+3', 13)],
  me3: [A(['少了', '少'], ['多了', '多']),C('14-10', 4),C('10-6', 4),C('4+4', 8)],
  me4: [A(['变多', '多'], ['变少', '少']),C('10-9', 1),C('9+1', 10),C('10+3', 13)],
  e1: [A(['one', '一个'], ['many', '很多个']),A(['one', '一根'], ['two', '两根']),A(['yes', '是'], ['no', '不是']),A(['is'], ['are'])],
  e2: [A(['one', 'one girl', '一个', '一个女孩'], ['many', '很多']),A(['no', '不是', '不用'], ['yes', '是']),A(['has'], ['have'])],
  e3: [A(['yes', '两个'], ['no', '一个']),A(['yes', '是', '多'], ['no', '不是']),A(['many', '很多个'], ['one', '一个'])],
  e4: [A(['more than one', '不止一个'], ['one', '一个']),A(['yes', '要'], ['no', '不要']),A(['frogs'], ['frog'])],
  c1: [A(['木'], ['林']),A(['木'], ['林']),A(['左右站', '左右'], ['上下叠', '上下']),A(['左右结构'], ['上下结构'])],
  c2: [A(['像'], ['不像']),A(['是', '像', '会'], ['不是']),A(['dì'], ['dī'])],
};


// Recording 1 predates the stricter limits. These are explicit edits to old fixture
// wording and answer forms. The dry run still sends each adapted plan through createPlan.
export const recordedClosingEdits: Readonly<Record<string, string>> = {
  e1: 'How did you count Tom first?',
  e2: 'What did you check about She first?',
  e3: 'How did you count two pens first?',
  c2: '你先留意了什么？',
};

export const recordedPlanEdits: Readonly<Record<string, readonly Partial<TeachStep>[]>> = {
  m3: [{}, { together: '一份给小蓝，一份留给小红。' }, { together: '6 ÷ 2 = 3。' }],
  me1: [{}, { together: '3 is smaller than 5.' }],
  me2: [{}, { together: '7 再添 3 就是 10。', togetherZh: '7 再添 3 就是 10。' }],
  me4: [
    { questionZh: 'more 是“更多”，星星变多还是变少？', check: A(['变多', 'up'], ['变少', 'down']) },
    { together: '9 + 1 = 10.', togetherZh: '9 + 1 = 10。' }, {},
    { question: '把星星合起来，一共有几颗？', together: '10 + 3 = 13.', togetherZh: '10 + 3 = 13。' },
  ],
  e2: [
    { question: "Is 'She' one person?", questionZh: 'She 是一个人吗？' },
    { goal: '比较主语', hintZh: 'I 和 She 后面用同一个词吗？', together: 'They use different words.', togetherZh: '后面用的词不一样。' },
    { question: 'Which fits: has or have?', questionZh: '用 has 还是 have？', together: 'She has a red cup.', togetherZh: 'She has a red cup。' },
  ],
  e3: [
    { togetherZh: 'two pens 是两支笔。' },
    { together: 'The pens are plural.', togetherZh: '这里的 pens 是复数。' },
    { hintZh: '空格用 This 还是 These？', together: 'These are two pens on the box.', togetherZh: '这些是盒子上的两支笔。' },
  ],
  e4: [
    { check: A(['yes', '是'], ['no', '不是']) },
    { question: 'When there are many, do we add an s?', questionZh: '有很多只时，要加 s 吗？',
      check: A(['yes', '要'], ['no', '不要']), together: 'For many, we add s.', togetherZh: '有很多只时要加 s。' },
    { together: 'I see three frogs.', togetherZh: 'I see three frogs。' },
  ],
  c1: [
    { question: '“林”的左边是什么？' }, {},
    { question: '两个木是并排站，还是叠起来？', hint: '两个木是左右站还是上下叠？' },
    { question: '林是什么结构？', hint: '左右结构还是上下结构？' },
  ],
  c2: [
    { question: '两个声调符号里，哪条线是往下掉的？', together: '往下掉的那条线是斜线。' },
  ],
};
