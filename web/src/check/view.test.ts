import { describe, it, expect } from 'vitest';
import type { GradedItem } from '@tutor/shared';
import { itemClass, applyEdits, mergeRegrade, explainText, allRight, practiceSeed, practiceFromCheck, homeworkAttempts } from './view';

const arith = (p: Partial<GradedItem>): GradedItem => ({
  n: 1, question: '8 + 5 =', student_answer: '12', correct_answer: '13', is_correct: false,
  check: { kind: 'arith', expr: '8+5' }, read_confidence: 0.9, ...p,
});
const word = (p: Partial<GradedItem>): GradedItem => ({
  n: 2, question: 'c_t (cat)', student_answer: 'cot', correct_answer: 'cat', is_correct: false, check: { kind: 'none' }, read_confidence: 0.6, ...p,
});

describe('itemClass', () => {
  it('before confirmation only low-confidence readings are marked (yellow)', () => {
    expect(itemClass(arith({ read_confidence: 0.5 }), false)).toBe('unsure');
    expect(itemClass(arith({}), false)).toBe('');
  });
  it('after confirmation items are ok or bad', () => {
    expect(itemClass(arith({ is_correct: true }), true)).toBe('ok');
    expect(itemClass(arith({}), true)).toBe('bad');
  });
  it('after confirmation a calculator-suspect item is unsure, not wrong', () => {
    expect(itemClass(arith({ suspect: true }), true)).toBe('unsure');
  });
});

describe('applyEdits (confirm step)', () => {
  it('re-verifies edited math answers with the calculator and needs no model call', () => {
    const { items, redo } = applyEdits([arith({})], { 0: '13' });
    expect(items[0]).toMatchObject({ student_answer: '13', is_correct: true, verified: true });
    expect(redo).toEqual([]);
  });
  it('edited non-math answers are sent for regrade; unedited ones are not', () => {
    const items = [arith({}), word({})];
    const r = applyEdits(items, { 1: 'cat' });
    expect(r.redo).toEqual([{ n: 2, question: 'c_t (cat)', answer: 'cat' }]);
    expect(applyEdits(items, { 1: 'cot' }).redo).toEqual([]);
  });
  it('does not mutate the input', () => {
    const items = [arith({})];
    applyEdits(items, { 0: '13' });
    expect(items[0].student_answer).toBe('12');
  });
});

describe('mergeRegrade', () => {
  it('updates matching items by n, mapping error_type none to empty', () => {
    const out = mergeRegrade([arith({}), word({ student_answer: 'cat' })], [{ n: 2, is_correct: true, correct_answer: 'cat', error_type: '' }]);
    expect(out[1]).toMatchObject({ is_correct: true, correct_answer: 'cat', error_type: '' });
    expect(out[0]).toMatchObject({ is_correct: false });
  });
  it('never lets the model override a calculator-verified item', () => {
    const out = mergeRegrade([arith({ n: 1, verified: true })], [{ n: 1, is_correct: true, correct_answer: '12', error_type: '' }]);
    expect(out[0]).toMatchObject({ is_correct: false, correct_answer: '13' });
  });
});

describe('explanations', () => {
  it('picks the language, falling back to the other one', () => {
    expect(explainText({ explain_zh: '中', explain_en: 'en' } as GradedItem, 'en')).toBe('en');
    expect(explainText({ explain_zh: '中' } as GradedItem, 'en')).toBe('中');
    expect(explainText({} as GradedItem, 'zh')).toBe('');
  });
  it('allRight is true only for a non-empty all-correct list', () => {
    expect(allRight([arith({ is_correct: true })])).toBe(true);
    expect(allRight([])).toBe(false);
  });
  it('practiceSeed carries the wrong item to the Practice page', () => {
    expect(practiceSeed('math', '加法', arith({ skill: '20以内的进位加法' }))).toEqual({
      subject: 'math', skill: '20以内的进位加法', question: '8 + 5 =', student: '12', correct: '13',
    });
    expect(practiceSeed('math', '加法', arith({})).skill).toBe('加法');
  });
});

describe('practiceFromCheck (Practice defaults to the latest sheet\'s mistakes)', () => {
  it('collects wrong items, skipping ones the calculator flagged as suspect', () => {
    const items = [arith({}), arith({ n: 2, is_correct: true }), arith({ n: 3, suspect: true }), word({ skill: 'Phonics' })];
    expect(practiceFromCheck({ subject: 'math', title: '加减法', items })).toEqual({
      subject: 'math', skill: '加减法',
      mistakes: [{ question: '8 + 5 =', student: '12', correct: '13' }, { question: 'c_t (cat)', student: 'cot', correct: 'cat' }],
    });
  });
  it('is null when everything is right', () => {
    expect(practiceFromCheck({ subject: 'math', title: 't', items: [arith({ is_correct: true })] })).toBeNull();
  });
  it('falls back to the first mistake skill when there is no title', () => {
    expect(practiceFromCheck({ subject: 'math', title: '', items: [arith({ skill: '进位加法' })] })?.skill).toBe('进位加法');
  });
});

describe('homeworkAttempts', () => {
  it('one attempt per confirmed item, skipping calculator-suspect items', () => {
    const items = [arith({ skill: '进位加法', error_type: 'careless' }), arith({ n: 2, is_correct: true, student_answer: '13' }), arith({ n: 3, suspect: true })];
    expect(homeworkAttempts({ worksheetId: 'w1', subject: 'math', title: '加法', items })).toEqual([
      { source: 'homework', subject: 'math', skill: '进位加法', question: '8 + 5 =', student: '12', correct: '13', right: false, err: 'careless', worksheetId: 'w1' },
      { source: 'homework', subject: 'math', skill: '加法', question: '8 + 5 =', student: '13', correct: '13', right: true, err: '', worksheetId: 'w1' },
    ]);
  });
});
