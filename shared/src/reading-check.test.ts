import { describe, expect, it } from 'vitest';
import { answerIn, judgeReading } from './reading-check';

const family = { options: ['sister', 'grandfather', 'uncle'], answer: 'grandfather' };
const rooms = { options: ['dining room', 'bathroom', 'bedroom'], answer: 'dining room' };
const kin = { options: ['grandmother', 'grandfather', 'father'], answer: 'father' };
const sum = { options: [], answer: '13', check: { kind: 'arith' as const, expr: '8+5' } };
const cmp = { options: [], answer: '>', check: { kind: 'compare' as const, left: '9', right: '6+2' } };

describe('answerIn (D68: her answer in what she said)', () => {
  it('finds the one printed option she names, as a whole word', () => {
    expect(answerIn(family, 'Is that correct to select grandfather?')).toBe('grandfather');
    expect(answerIn(kin, 'is it grandmother')).toBe('grandmother');
    expect(answerIn(kin, 'father 对吗？')).toBe('father');
    expect(answerIn(rooms, 'I think dining room')).toBe('dining room');
    expect(answerIn({ options: ['in', 'on', 'under'], answer: 'on' }, 'I think on')).toBe('on'); // not the "in" of think
    expect(answerIn({ options: ['apple', 'apple pie', 'pie'], answer: 'pie' }, 'apple pie please')).toBe('apple pie');
  });
  it('a letter on its own names a labelled option', () => {
    expect(answerIn({ options: ['A. This', 'B. These'], answer: 'B. These' }, 'B')).toBe('B. These');
  });
  it('two options or none named is no answer', () => {
    expect(answerIn(family, 'sister or uncle?')).toBeNull();
    expect(answerIn(family, 'what does father mean?')).toBeNull();
    expect(answerIn(family, '这题什么意思？')).toBeNull();
  });
  it('a help question that names an option is not an answer, but an option worded as a question is', () => {
    expect(answerIn(family, 'what does grandfather mean?')).toBeNull();
    expect(answerIn(family, 'grandfather 是什么意思？')).toBeNull();
    expect(answerIn({ options: ['What colour is it?', 'How old are you?'], answer: 'How old are you?' }, 'How old are you?')).toBe('How old are you?');
  });
  it('a maths question takes a lone number or sign', () => {
    expect(answerIn(sum, '是13吗？')).toBe('13');
    expect(answerIn(sum, '8加5是13还是14？')).toBeNull();
    expect(answerIn(cmp, '填大于号对吗')).toBe('>');
  });
  it('a question without options or maths has no answer in free words', () => {
    expect(answerIn({ options: [], answer: '太阳' }, '是太阳吗')).toBeNull();
  });
});

describe('judgeReading (D68: code decides, never a model)', () => {
  it('marks the option against the key and names the right one', () => {
    expect(judgeReading(family, 'grandfather')).toEqual({ answer: 'grandfather', right: true, correct: 'grandfather' });
    expect(judgeReading(family, 'Uncle.')).toEqual({ answer: 'uncle', right: false, correct: 'grandfather' });
  });
  it('maths goes by the calculator answer', () => {
    expect(judgeReading(sum, '13')).toMatchObject({ right: true });
    expect(judgeReading(sum, '14')).toMatchObject({ right: false, correct: '13' });
    expect(judgeReading(cmp, '<')).toMatchObject({ right: false, correct: '>' });
  });
  it('text answers match the key; no key means no verdict', () => {
    expect(judgeReading({ options: [], answer: '太阳' }, '太阳')).toMatchObject({ right: true });
    expect(judgeReading({ options: [], answer: '太阳' }, '时间')).toMatchObject({ right: false });
    expect(judgeReading({ ...family, answer: '' }, 'grandfather')).toBeNull();
    expect(judgeReading(family, '  ')).toBeNull();
  });
});
