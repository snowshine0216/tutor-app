import { describe, it, expect } from 'vitest';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { focusOrder, labelOf, nextQuestion, questionOf, readSteps, spokenQuestion, voiceNext, wanted } from './steps';

const q = (n: number, more: Partial<LessonQuestion> = {}): LessonQuestion => ({ n, sentence: `Question ${n}?`, meaning: '问你从哪里来', prompt: '你会怎么回答？',
  keywords: [{ word: 'from', meaning: '来自' }], options: [], ...more });
const lesson: Lesson = { id: 'l', subject: 'english', questions: [q(1)] };
const three: Lesson = { ...lesson, questions: [q(1), q(2, { keywords: [] }), q(3)] };

describe('readSteps (拍照读题 order)', () => {
  it('F4 (R61): the knowledge boxes come first, then the question and the whole sentence (no inaccurate keywords step)', { meta: { guards: ['R61.2'] } }, () => {
    const points = [{ text: '知识点总结 Where are you from? → I am from + 国家', explain: '用 I am from 回答' }];
    expect(readSteps({ ...lesson, points }).map((s) => s.kind)).toEqual(['point', 'question']);
    expect(readSteps({ ...lesson, points })[0]).toMatchObject({ kind: 'point', text: points[0].text, explain: points[0].explain });
  });
  it('a page without boxes starts with the question and omits keywords', () => {
    expect(readSteps(lesson).map((s) => s.kind)).toEqual(['question']);
  });
  it('D67: every question on the photo gets its own steps, in order', { meta: { guards: ['R74.2'] } }, () => {
    expect(readSteps(three).map((s) => s.kind === 'point' ? 'p' : `${s.kind}${s.q}`))
      .toEqual(['question0', 'question1', 'question2']);
  });
  it('D67: the question she asked for comes first, the rest follow round', () => {
    expect(focusOrder(three, '第 2 题')).toEqual([1, 2, 0]);
    expect(focusOrder(three, '')).toEqual([0, 1, 2]);
    expect(focusOrder(three, '第 9 题')).toEqual([0, 1, 2]);
    expect(readSteps(three, focusOrder(three, '3'))[0]).toEqual({ kind: 'question', q: 2 });
  });
  it('D71: 想看哪一题 finds a sub-question by its paper label, or the first part of that number', { meta: { guards: ['R76.6'] } }, () => {
    const parts: Lesson = { ...lesson, questions: [q(1, { label: '1' }), q(2, { label: '2(1)' }), q(3, { label: '2(2)' }), q(4, { label: '3' })] };
    expect(focusOrder(parts, '第2(2)题')[0]).toBe(2);
    expect(focusOrder(parts, '2（2）')[0]).toBe(2);
    expect(focusOrder(parts, '第 2 题')[0]).toBe(1);
    expect(focusOrder(parts, '第 3 题')[0]).toBe(3);
  });
  it('returns -1 when 想看哪一题 names a skipped part instead of opening its sibling, while bare number opens the first readable part', { meta: { guards: ['R406.27'] } }, () => {
    const parts: Lesson = { ...lesson, questions: [q(1, { label: '1' }), q(2, { label: '2(1)' })], skipped: ['2(2)'] };
    expect(wanted(parts, '2(2)')).toBe(-1);
    expect(wanted(parts, '第 2（2）题')).toBe(-1);
    expect(wanted(parts, '2')).toBe(1);
    expect(wanted(parts, '第 2 题')).toBe(1);
  });
});

describe('nextQuestion (D67: 下一题)', () => {
  const steps = readSteps({ ...three, points: [{ text: 'box', explain: 'e' }] });
  it('from any step of a question, the next question; none after the last', () => {
    expect(nextQuestion(steps, 0)).toBe(1);
    expect(nextQuestion(steps, 1)).toBe(2);
    expect(nextQuestion(steps, 2)).toBe(3);
    expect(nextQuestion(steps, 3)).toBe(-1);
    expect(nextQuestion(steps, 4)).toBe(-1);
  });
  it('the question shown for a step: a knowledge box shows the first one', () => {
    expect(questionOf(steps, 0)).toBe(0);
    expect(questionOf(steps, 2)).toBe(1);
  });
});

describe('spokenQuestion (D67)', () => {
  it('reads the question, then every option in printed order', { meta: { guards: ['R74.3'] } }, () => {
    expect(spokenQuestion(q(1, { sentence: "My father's father is my ___.", options: ['sister', 'grandfather', 'uncle'] })))
      .toBe("My father's father is my ___. sister. grandfather. uncle.");
    expect(spokenQuestion(q(2, { sentence: '8 + 5 = ?' }))).toBe('8 + 5 = ?');
  });
});

describe('voiceNext (D70: 下一题 while the voice chat is live)', () => {
  it('names the question, then reads it with its options, in the page language', () => {
    expect(voiceNext(q(2, { sentence: 'Which one is a pet?', options: ['cat', 'apple'] }), true)).toBe('Question 2. Which one is a pet? cat. apple.');
    expect(voiceNext(q(4, { sentence: '“里”字共___笔' }), false)).toBe('第 4 题。“里”字共___笔');
  });
  it('D71: a sub-question is named by its paper label', { meta: { guards: ['R76.7'] } }, () => {
    expect(voiceNext(q(3, { label: '2(2)', sentence: '“里”字共___笔' }), false)).toBe('第 2 题第 2 小题。“里”字共___笔');
    expect(voiceNext(q(3, { label: '2(2)', sentence: 'Which one?' }), true)).toBe('Question 2, part 2. Which one?');
    expect(voiceNext(q(5, { label: '4', sentence: 'Which one?' }), true)).toBe('Question 4. Which one?');
  });
  it('D71: the label shown is the paper\'s, or the position when there is none', { meta: { guards: ['R76.8'] } }, () => {
    expect(labelOf(q(3, { label: '2(2)' }))).toBe('2(2)');
    expect(labelOf(q(3))).toBe('3');
  });
});

it('R79 starts English math with the Chinese translation and no method box', { meta: { guards: ['R79.2'] } }, () => {
  const math = { ...lesson, subject: 'math' as const, points: [{ text: 'Hint', explain: '用减法' }] };
  expect(readSteps(math)).toEqual([{kind:'question',q:0}]);
  expect(spokenQuestion(math.questions[0], math.subject)).toBe(math.questions[0].sentence);
});

it('keeps points for a notes-only math page and returns -1 from questionOf', { meta: { guards: ['R358.15'] } }, () => {
  const mathNotes: Lesson = { id: 'm-notes', subject: 'math', points: [{ text: '凑十法', explain: '先凑成十' }], questions: [] };
  const steps = readSteps(mathNotes);
  expect(steps).toEqual([{ kind: 'point', text: '凑十法', explain: '先凑成十' }]);
  expect(questionOf(steps, 0)).toBe(-1);
});
