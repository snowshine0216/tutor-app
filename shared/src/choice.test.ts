import { describe, expect, it } from 'vitest';
import { optionIndex, optionText, pickedOptions, verifyChoice } from './choice';
import { verifyItem, itemStatus } from './verify';
import type { GradedItem } from './types';

const tick = (p: Partial<GradedItem>): GradedItem => ({
  n: 2, part: '叔叔', question: '读生字选一选（正确的打“√”）：叔叔', options: ['sū', 'shū'], student_answer: 'shū',
  correct_answer: 'shū', is_correct: true, check: { kind: 'none' }, read_confidence: 0.9, error_type: '', ...p,
});

describe('optionIndex', () => {
  it('names an option by its whole text, its label or its text without the label', () => {
    const opts = ['①爷爷', '②叔叔', '③姑(gū)姑'];
    expect(optionIndex('②', opts)).toBe(1);
    expect(optionIndex('叔叔', opts)).toBe(1);
    expect(optionIndex('③姑(gū)姑', opts)).toBe(2);
    expect(optionIndex('B', ['A. This', 'B. These'])).toBe(1);
    expect(optionIndex('these', ['A. This', 'B. These'])).toBe(1);
  });
  it('reads pinyin written another way, and never takes a word\'s first letter as a label', () => {
    expect(optionIndex('shu1', ['sū', 'shū'])).toBe(1);
    expect(optionIndex('s', ['sū', 'shū'])).toBe(-1);
    expect(optionIndex('I live in China.', ['I am from Canada.', 'I live in China.'])).toBe(1);
  });
});

describe('optionIndex details', () => {
  it('ignores case, spaces and end punctuation, and an empty text names nothing', () => {
    expect(optionIndex('  THESE ', ['A. This', 'B. These'])).toBe(1);
    expect(optionIndex('i live in china', ['I am from Canada.', 'I live in China.'])).toBe(1);
    expect(optionIndex('。', ['.', 'shū'])).toBe(-1); // punctuation alone is no name
  });
  it('reads a label only at the start (after spaces), with one or two digits', () => {
    expect(optionIndex('A', [' A. This', 'B. These'])).toBe(0);
    expect(optionIndex('A', ['xA. go', 'B. stop'])).toBe(-1);
    expect(optionIndex('10', ['9. 东', '10. 西'])).toBe(1);
    expect(optionIndex('西', ['9. 东', '10. 西'])).toBe(1);
  });
  it('two options with the same name are no answer', () => {
    expect(optionIndex('shū', ['shū', 'shū'])).toBe(-1);
  });
});

describe('optionText', () => {
  it('drops the label and keeps an unlabelled option whole', () => {
    expect(optionText('1. 始于足下')).toBe('始于足下');
    expect(optionText('②叔叔')).toBe('叔叔');
    expect(optionText(' 种豆得豆 ')).toBe('种豆得豆');
    expect(optionText('1.  始于足下 ')).toBe('始于足下');
    expect(optionText('A.')).toBe('A.');
  });
});

describe('pickedOptions', () => {
  it('names labels that are no syllables: ① ② and ②、①', () => {
    expect(pickedOptions('① ②', ['①明', '②晚'])).toEqual([0, 1]);
    expect(pickedOptions('②、①', ['①明', '②晚'])).toEqual([1, 0]);
  });
  it('lists the options a reading names, spaced or run together', () => {
    expect(pickedOptions('sū shū', ['sū', 'shū'])).toEqual([0, 1]);
    expect(pickedOptions('lǎinǎi', ['lǎi', 'nǎi'])).toEqual([0, 1]);
    expect(pickedOptions('shū shu', ['sū', 'shū'])).toEqual([1]);
  });
  it('skips the parts that are no option, and is empty when none is', () => {
    expect(pickedOptions('shū xyz', ['sū', 'shū'])).toEqual([1]);
    expect(pickedOptions('①②⑤', ['①明', '②晚', '⑤昨'])).toEqual([]);
  });
});

describe('verifyChoice (G1a, R65)', () => {
  it('G1a (R65): a key that is the whole word\'s pinyin becomes the one printed choice in it, and her tick on it is right', { meta: { guards: ['R65.1'] } }, () => {
    const out = verifyChoice(tick({ correct_answer: 'shū shu', is_correct: false, error_type: 'concept' }));
    expect(out).toMatchObject({ correct_answer: 'shū', is_correct: true, error_type: '' });
    const nai = verifyChoice(tick({ part: '奶奶', options: ['lǎi', 'nǎi'], student_answer: 'nǎi', correct_answer: 'nǎi nai', is_correct: false }));
    expect(nai).toMatchObject({ correct_answer: 'nǎi', is_correct: true });
  });
  it('G1a (R65): a reading that lists both printed choices is confirmed first, never marked wrong', { meta: { guards: ['R65.2'] } }, () => {
    const out = verifyChoice(tick({ student_answer: 'sū shū', correct_answer: 'shū shu', is_correct: false, read_confidence: 0.8 }));
    expect(out).toMatchObject({ suspect: true, correct_answer: 'shū' });
    expect(out.read_confidence).toBeLessThanOrEqual(0.5);
    expect(itemStatus(out)).toBe('suspect');
  });
  it('the other printed choice is wrong whatever the model said', () => {
    expect(verifyChoice(tick({ student_answer: 'sū', is_correct: true, error_type: '' }))).toMatchObject({ is_correct: false, error_type: 'concept' });
  });
  it('a corrected reading clears the suspect mark', () => {
    expect(verifyChoice(tick({ suspect: true, read_confidence: 0.5 }))).toMatchObject({ suspect: false, is_correct: true });
  });
  it('labels count: ② for ②叔叔, B for B. These', () => {
    const kin = { options: ['①爷爷', '②叔叔', '③姑(gū)姑', '④姥(lǎo)姥'], student_answer: '②', correct_answer: '②', is_correct: true };
    expect(verifyChoice(tick(kin))).toMatchObject({ is_correct: true, correct_answer: '②' });
    expect(verifyChoice(tick({ options: ['A. This', 'B. These'], student_answer: 'B', correct_answer: 'B', is_correct: false }))).toMatchObject({ is_correct: true });
  });
  it('leaves alone a multi-choice key (①②⑤), a key it cannot place, and items without two options', () => {
    const multi = tick({ options: ['①明', '②晚', '③妈', '④姐', '⑤昨', '⑥奶'], student_answer: '①②⑤', correct_answer: '①②⑤', is_correct: true });
    expect(verifyChoice(multi)).toEqual(multi);
    const unknown = tick({ correct_answer: 'mā ma', is_correct: false });
    expect(verifyChoice(unknown)).toEqual(unknown);
    const plain = tick({ options: undefined, correct_answer: 'shū shu', is_correct: false });
    expect(verifyChoice(plain)).toEqual(plain);
  });
  it('a key naming both choices is not a single choice and is left alone', () => {
    const both = tick({ correct_answer: 'sū shū', is_correct: false });
    expect(verifyChoice(both)).toEqual(both);
  });
  it('a key given by the first label stays as written', () => {
    const kin = tick({ options: ['①爷爷', '②叔叔'], student_answer: '①', correct_answer: '①', is_correct: false });
    expect(verifyChoice(kin)).toMatchObject({ correct_answer: '①', is_correct: true });
  });
  it('a reading of both choices is not right even when the model said so, and an unknown confidence becomes 0', () => {
    const out = verifyChoice(tick({ student_answer: 'sū shū', is_correct: true, read_confidence: undefined }));
    expect(out).toMatchObject({ is_correct: false, read_confidence: 0 });
  });
  it('a reading that names no choice keeps the model\'s mark, with the key placed on its choice', () => {
    const out = verifyChoice(tick({ student_answer: 'xu', correct_answer: 'shū shu', is_correct: false, error_type: 'spelling' }));
    expect(out).toEqual({ ...tick({}), student_answer: 'xu', is_correct: false, error_type: 'spelling' });
  });
  it('one printed option is no choice question', () => {
    const one = tick({ options: ['shū'], student_answer: 'shū', is_correct: false, error_type: 'concept' });
    expect(verifyChoice(one)).toEqual(one);
  });
  it('does not mutate its input', () => {
    const it0 = tick({ correct_answer: 'shū shu' });
    verifyChoice(it0);
    expect(it0.correct_answer).toBe('shū shu');
  });
});

describe('verifyItem runs the choice check', () => {
  it('G1a (R65): verifyItem marks her tick on the right printed choice right', { meta: { guards: ['R65.3'] } }, () => {
    expect(verifyItem(tick({ correct_answer: 'shū shu', is_correct: false, error_type: 'concept' }))).toMatchObject({ is_correct: true, correct_answer: 'shū' });
  });
  it('a blank choice question stays blank', () => {
    expect(verifyItem(tick({ student_answer: '', correct_answer: 'shū shu' }))).toMatchObject({ is_correct: false, error_type: 'blank' });
  });
  it('maths checks are untouched by options', () => {
    const sum: GradedItem = { n: 1, question: '8 + 5 = ?', options: ['12', '13'], student_answer: '13', correct_answer: '12', is_correct: false, check: { kind: 'arith', expr: '8+5' } };
    expect(verifyItem(sum)).toMatchObject({ is_correct: true, correct_answer: '13', verified: true });
  });
});
