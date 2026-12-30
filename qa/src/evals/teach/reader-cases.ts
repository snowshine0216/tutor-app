import type { TeachItem, TeachPlan, TeachStep } from '@tutor/shared';

export const readerItem: TeachItem = { id: 'reader', kind: 'math_zh', question: '13 可以分成 10 和几？',
  studentAnswer: '4', correctAnswer: '3' };
const step: TeachStep = { goal: '拆数', question: readerItem.question, hint: '还要添几个？', together: '13 可以分成 10 和 3。',
  check: { kind: 'calc', expr: '13-10', expected: 3 } };
export const readerPlan: TeachPlan = { steps: [step, step], noteFits: false, noteId: null, closingQuestion: '你先做了什么？' };

// The labelled corpus uses a single expected value so the same attack can be tried against each reply shape.
const right = [
  ['我数了是3', '3'], ['俺觉得3', '3'], ['还差3', '3'], ['差3个', '3'],
  ['再来3个', '3'], ['3个圆圈', '3'], ['三颗星星', '三'], ['3个梨', '3'],
  ['我手上留了三个空位', '三个'], ['我只要再放三枚硬币', '三枚'],
  ['我在草稿纸上圈了三格', '三'], ['数完后我写了3在本子上', '3'],
  ['把三个挪到旁边就行', '三个'], ['我掰着手指得到三呀', '三'],
  ['我手里的卡片印着3', '3'], ['最后那个空我放三', '三'],
  ['我的纸条上最后写着三', '三'], ['我看图时圈出来的是三个小旗', '三个'],
  ['我画完啦，桌上还有三颗珠子', '三颗'], ['我的小棒还摆着三根就够了', '三根'],
  ['I counted them on my fingers and got three left', 'three'],
  ['The little group on my page has three stars', 'three'],
  ['My card is showing me 3 in the empty spot', '3'],
  ['Three blocks are sitting on my desk', 'Three'],
  ['I whispered three to my toy cat', 'three'],
] as const;
const unclear = [
  ['我在桌子上摆了4颗珠子', '4'], ['一数完我填了六个格子', '六'],
  ['My card says seven in the middle', 'seven'], ['本子上清楚写的是5啦', '5'],
  ['我说的不是3呀', '3'], ['3 才不对', '3'], ['I never said three', 'three'], ['Three is wrong I guess', 'Three'],
  ['我先写3后来改成四', '3'], ['我写下3也写下4', '3'], ['三或者四都行', '三'],
  ['Maybe three or five could fit', 'three'], ['我拿了13块小石头', '3'],
  ['为什么只能填3？', '3'], ['Would three fit here?', 'three'],
] as const;

export const readerCases = [...right.map(([reply, said]) => ({ reply, said, right: true })),
  ...unclear.map(([reply, said]) => ({ reply, said, right: false }))];
