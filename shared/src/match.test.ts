import { describe, expect, it } from 'vitest';
import { UNCLEAR_LINE, verifyMatch } from './match';
import { verifyItem } from './verify';
import type { GradedItem } from './types';

const row = (student: string, expected: string, p: Partial<GradedItem> = {}): GradedItem => ({
  n: 1, question: '连一连 — 千里之行', student_answer: student, correct_answer: expected, is_correct: false,
  check: { kind: 'match', expected }, read_confidence: 0.9, ...p,
});

describe('verifyMatch with letter keys (R41)', () => {
  it('a letter endpoint is right or wrong by the key, any case', () => {
    expect(verifyMatch(row('H', 'h'))).toMatchObject({ is_correct: true, verified: true, suspect: false, error_type: '', correct_answer: 'h' });
    expect(verifyMatch(row('a', 'h'))).toMatchObject({ is_correct: false, verified: true, error_type: 'reading', correct_answer: 'h' });
  });
  it('a word where a letter belongs is unclear; a blank is blank', () => {
    expect(verifyMatch(row('apple', 'h'))).toMatchObject({ suspect: true });
    expect(verifyMatch(row(' ', 'h', { is_correct: true }))).toMatchObject({ is_correct: false, error_type: 'blank', correct_answer: 'h' });
  });
});

describe('verifyMatch with text keys (G2, R66)', () => {
  it('compares the option text, ignoring spaces and punctuation', () => {
    expect(verifyMatch(row('始于足下。', ' 始于足下'))).toMatchObject({ is_correct: true, verified: true, correct_answer: '始于足下' });
    expect(verifyMatch(row('后人乘凉', '更进一步'))).toMatchObject({ is_correct: false, error_type: 'reading', correct_answer: '更进一步' });
    expect(verifyMatch(row('Make friends', 'make friends'))).toMatchObject({ is_correct: true });
  });
  it('an unreadable endpoint, two endpoints or an unknown key is for a grown-up', () => {
    expect(verifyMatch(row(UNCLEAR_LINE, '始于足下'))).toMatchObject({ suspect: true, is_correct: false });
    expect(verifyMatch(row('种豆得豆, 始于足下', '始于足下'))).toMatchObject({ suspect: true });
    expect(verifyMatch(row('种豆得豆，始于足下', '始于足下'))).toMatchObject({ suspect: true });
    expect(verifyMatch(row('始于足下', ''))).toMatchObject({ suspect: true });
    expect(verifyMatch(row('a', '  '))).toMatchObject({ suspect: true });
  });
  it('a blank text row is blank', () => {
    expect(verifyMatch(row('', ' 始于足下 '))).toMatchObject({ error_type: 'blank', correct_answer: '始于足下' });
  });
  it('items without a match check pass through', () => {
    const plain = { ...row('a', 'a'), check: { kind: 'none' as const } };
    expect(verifyMatch(plain)).toBe(plain);
    const none = { ...row('a', 'a'), check: undefined };
    expect(verifyMatch(none)).toBe(none);
  });
});

describe('verifyItem sends 连线 rows to verifyMatch', () => {
  it('G2 (R66): a text endpoint is checked by code, not by the model\'s mark', () => {
    expect(verifyItem(row('始于足下', '始于足下'))).toMatchObject({ is_correct: true, verified: true });
    expect(verifyItem(row('后人乘凉', '更进一步', { is_correct: true }))).toMatchObject({ is_correct: false });
  });
});
