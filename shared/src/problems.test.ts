import { expect, it } from 'vitest';
import { homeworkAttempts, homeworkOccurrences, questionScore, stampOccurrences } from './problems';
import type { GradedItem } from './types';

const item = (student_answer: string, more: Partial<GradedItem> = {}): GradedItem => ({
  question: 'blocks — match the word to its meaning', student_answer,
  correct_answer: 'h', is_correct: false, check: { kind: 'none' }, ...more,
});
const attempts = (items: GradedItem[]) => homeworkAttempts({ worksheetId: 'help-photo', subject: 'english', title: 'Matching', items });

it('an unanswered photo question is available for explanation without becoming an attempt', { meta: { guards: ['R45.1'] } }, () => {
  expect(attempts([item(''), item('   ')])).toEqual([]);
});
it('questions asked as text are not homework answers, while an actual question-shaped answer is preserved', { meta: { guards: ['R45.2'] } }, () => {
  expect(attempts([item('blocks 是什么意思？'), item('how do I match this?')])).toEqual([]);
  expect(attempts([item('How are you?', { correct_answer: 'How are you?', is_correct: true })])).toHaveLength(1);
});
it('a submitted wrong answer is still saved alongside an unanswered question', () => {
  expect(attempts([item(''), item('a')])).toEqual([expect.objectContaining({ student: 'a', right: false })]);
});
it('an incomplete multi-step problem keeps its actual submitted answer', () => {
  expect(attempts([item('8-3=5', { n: 1, part: '算式' }), item('', { n: 1, part: '答' })])).toHaveLength(1);
});
it('help written into one step is excluded while another submitted step is retained', () => {
  const rows = attempts([item('8-3=5', { n: 1, part: '算式' }), item('这题怎么做？', { n: 1, part: '答' })]);
  expect(rows).toHaveLength(1);
  expect(rows[0].student).not.toContain('怎么做');
});
it('retains a whitespace-only second step as unanswered in an otherwise answered problem', () => {
  const rows = attempts([item('5', { n: 1, part: '算式', is_correct: true }), item('   ', { n: 1, part: '答' })]);
  expect(rows[0].student).toContain('空着');
});

// R72 (J1, 2026-12-14): 2(1)–2(3) each have two blanks under one n. They were one problem, so 2(2)'s wrong 第五笔
// was saved under 2(1)'s "我" stem, and 4(1)'s 时间 under 4(2)'s stem.
const zh = (n: number, part: string, question: string, student_answer: string, correct_answer: string): GradedItem =>
  ({ n, part, question, student_answer, correct_answer, is_correct: student_answer === correct_answer, check: { kind: 'none' } });
const strokeSheet = [
  zh(2, '(1)第一空', '“我”字共___笔，第五笔是___', '7', '7'),
  zh(2, '(1)第二空', '“我”字共___笔，第五笔是___', '斜钩', '斜钩'),
  zh(2, '(2)第一空', '“里”字共___笔，第五笔是___', '7', '7'),
  zh(2, '(2)第二空', '“里”字共___笔，第五笔是___', '一', '竖（丨）'),
  zh(4, '(1)第一空', '“明、晚、昨、春”都含有“日”字，意思都和___有关', 'shí间', '太阳'),
  zh(4, '(2)第一空', '“妈、姐、妹”的偏旁都是___，含有这个偏旁的字意思都和___有关', '女', '女'),
  zh(4, '(2)第二空', '“妈、姐、妹”的偏旁都是___，含有这个偏旁的字意思都和___有关', '女性', '女性'),
];
const chinese = (items: GradedItem[]) => homeworkAttempts({ worksheetId: 'strokes', subject: 'chinese', title: '第七单元', items });

it('R72: each sub-question (1)(2) of one numbered question is its own problem, saved under its own stem', { meta: { guards: ['R72.1'] } }, () => {
  const wrong = chinese(strokeSheet).filter((a) => !a.right);
  expect(wrong).toEqual([
    expect.objectContaining({ question: '“里”字共___笔，第五笔是___', student: '(2)第二空：一', correct: '(2)第二空：竖（丨）' }),
    expect.objectContaining({ question: '“明、晚、昨、春”都含有“日”字，意思都和___有关', student: 'shí间', correct: '太阳' }),
  ]);
  expect(chinese(strokeSheet)).toHaveLength(4);
  expect(questionScore(strokeSheet)).toEqual({ right: 2, total: 4 });
});
it('R72: sub-questions under one shared heading still split by their (k) label', () => {
  const heading = strokeSheet.slice(0, 4).map((it) => ({ ...it, question: '笔顺、笔画填一填' }));
  expect(chinese(heading).map((a) => a.right)).toEqual([true, false]);
});
it('R72: a word problem whose steps share n and text stays one problem', () => {
  const steps = [zh(1, '算式', '小明有16个苹果，吃了7个，还剩几个？', '16-7=9', '16-7=9'), zh(1, '答', '小明有16个苹果，吃了7个，还剩几个？', '9', '9')];
  expect(questionScore(steps)).toEqual({ right: 1, total: 1 });
});
it('R72: unlabelled sub-questions split where a blank name repeats', () => {
  const plain = strokeSheet.slice(0, 4).map((it) => ({ ...it, part: it.part?.replace(/^\(\d\)/, '') }));
  expect(chinese(plain).map((a) => a.question)).toEqual(['“我”字共___笔，第五笔是___', '“里”字共___笔，第五笔是___']);
});

// figure.attach: the occurrence of each saved attempt, parallel to homeworkAttempts, so a crop binds to its printed question.
it('figure.attach: homeworkOccurrences is parallel to homeworkAttempts and names question n and the sub-question label', () => {
  const items = [
    item('5', { n: 1, part: '(1)算式', is_correct: true }), item('5', { n: 1, part: '(1)答', is_correct: true }),
    item('7', { n: 1, part: '(2)算式', is_correct: true }), item('7', { n: 1, part: '（2）答', is_correct: true }),
    item('a', { n: 2 }), item('b'), item('', { n: 3 }),
  ];
  const r = { worksheetId: 'w', subject: 'math' as const, title: 't', items: stampOccurrences(items) };
  const occurrences = homeworkOccurrences(r);
  expect(occurrences).toHaveLength(homeworkAttempts(r).length);
  expect(occurrences).toEqual([{ occ: 0, n: 1, part: '(1)' }, { occ: 2, n: 1, part: '(2)' }, { occ: 4, n: 2, part: '' }, { occ: 5, part: '' }]);
});

it('figure.attach: homeworkOccurrences marks a visual occurrence so a save without a crop records it as missing', { meta: { guards: ['R186.6'] } }, () => {
  const items = [
    item('2', { n: 1, is_correct: false, figure: { kind: 'diagram', regions: [{ x: 0, y: 0, w: 0.5, h: 0.5 }] } }),
    item('3', { n: 2, is_correct: true, figure: { kind: 'uncertain' } }), item('4', { n: 3, is_correct: true, figure: { kind: 'text-only' } }), item('5', { n: 4, is_correct: true }),
  ];
  const r = { worksheetId: 'w', subject: 'math' as const, title: 't', items: stampOccurrences(items) };
  expect(homeworkOccurrences(r)).toEqual([{ occ: 0, n: 1, part: '', visual: true }, { occ: 1, n: 2, part: '', visual: true }, { occ: 2, n: 3, part: '' }, { occ: 3, n: 4, part: '' }]);
});
