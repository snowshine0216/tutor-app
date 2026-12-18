import { describe, expect, it } from 'vitest';
import { answerIn, assessReadingAnswer, buildEnglishFillSpec, judgeReading, type KeyedReading } from './reading-check';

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

describe('constrained English fill-in evidence and checking', () => {
  const mkFill = (sentence: string, answer: string, accepted: string[] = [], evidence = ''): KeyedReading => {
    const answerSpec = buildEnglishFillSpec({ subject: 'english', kind: 'fill', sentence, options: [], answer, accepted, evidence });
    return { sentence, options: [], answer: answerSpec.kind === 'english-fill' ? answerSpec.answer : '', answerSpec };
  };

  it('accepts Q5/Q13 polite dialogue replies inside Chinese speech and equivalent polite phrasing', () => {
    const q = mkFill('A: Can I have some water, please? B: ___', 'Sure, here you are.', ['Here you are.']);
    expect(q.answerSpec?.kind).toBe('english-fill');
    for (const said of ['Sure, here you are', '我觉得是 Sure, here you are 对吗', 'Here you are.', 'Of course, here you are!']) {
      const a = answerIn(q, said);
      expect(a).not.toBeNull();
      expect(judgeReading(q, a!)).toMatchObject({ right: true });
    }
    const incomplete = answerIn(q, 'Here you');
    expect(incomplete).not.toBeNull();
    expect(judgeReading(q, incomplete!)).toMatchObject({ right: false });
  });

  it('accepts Q14 auxiliary fill-in with Do, I do, Yes I do, and repeated-context blanks', () => {
    const q1 = mkFill('A: Do you like apples? B: Yes, I ___.', 'do');
    const q2 = mkFill('___ you like apples? Yes, I ___.', 'Do');
    expect(q1.answerSpec?.kind).toBe('english-fill');
    expect(q2.answerSpec?.kind).toBe('english-fill');
    for (const q of [q1, q2]) {
      for (const said of ['Do', 'do 对吗', 'I do', 'Yes, I do', '我觉得填 do']) {
        const a = answerIn(q, said);
        expect(a).not.toBeNull();
        expect(judgeReading(q, a!)).toMatchObject({ right: true });
      }
      const wrong = answerIn(q, 'Does 对吗');
      expect(wrong).not.toBeNull();
      expect(judgeReading(q, wrong!)).toMatchObject({ right: false });
    }
  });

  it('checks missing-letter questions (initial, middle, final, multi-letter), spaced letters, full words, and wrong letters', () => {
    const soup = mkFill('Look and complete the word: sou___', 'p', ['soup']);
    const initial = mkFill('Complete the word: ___at', 'cat');
    const middle = mkFill('Complete the word: c___t', 'a', ['cat']);
    const tongue = mkFill('Complete the word: t__gue', 'tongue', ['on']);
    expect(soup.answerSpec?.kind).toBe('english-fill');
    expect(initial.answerSpec?.kind).toBe('english-fill');
    expect(middle.answerSpec?.kind).toBe('english-fill');
    expect(tongue.answerSpec?.kind).toBe('english-fill');

    for (const said of ['p', 'P 对吗', '填 p', 'soup', 'S O U P', 's-o-u-p']) {
      const a = answerIn(soup, said);
      expect(a).not.toBeNull();
      expect(judgeReading(soup, a!)).toMatchObject({ right: true });
    }
    expect(judgeReading(initial, answerIn(initial, 'c')!)).toMatchObject({ right: true });
    expect(judgeReading(initial, answerIn(initial, 'cat')!)).toMatchObject({ right: true });
    expect(judgeReading(middle, answerIn(middle, 'a')!)).toMatchObject({ right: true });
    expect(judgeReading(tongue, answerIn(tongue, 'tongue')!)).toMatchObject({ right: true });
    expect(judgeReading(tongue, answerIn(tongue, 'on')!)).toMatchObject({ right: true });
    expect(judgeReading(tongue, answerIn(tongue, 't o n g u e')!)).toMatchObject({ right: true });

    const wrongLetter = answerIn(soup, 'b 对吗');
    expect(wrongLetter).not.toBeNull();
    expect(judgeReading(soup, wrongLetter!)).toMatchObject({ right: false });
  });

  it('checks Q17 passage comprehension words with singular/plural equivalents', () => {
    const q = mkFill('Amy likes oranges very much. What fruit does Amy like? ___', 'orange', [], 'Amy likes oranges');
    expect(q.answerSpec?.kind).toBe('english-fill');
    for (const said of ['Orange', 'oranges', 'an orange', '我觉得是 orange']) {
      const a = answerIn(q, said);
      expect(a).not.toBeNull();
      expect(judgeReading(q, a!)).toMatchObject({ right: true });
    }
    const wrong = answerIn(q, 'apple 对吗');
    expect(wrong).not.toBeNull();
    expect(judgeReading(q, wrong!)).toMatchObject({ right: false });
  });

  it('rejects Chinese fills (R76), ambiguous open fills, unrelated multi-blanks, and inconsistent pattern keys', () => {
    expect(buildEnglishFillSpec({
      subject: 'chinese', kind: 'fill', sentence: '“明、晚、昨、春”都含有“日”字，意思都和___有关。', options: [], answer: '时间',
    })).toEqual({ kind: 'unresolved' });
    expect(buildEnglishFillSpec({
      subject: 'english', kind: 'fill', sentence: 'I like ___.', options: [], answer: 'apples',
    })).toEqual({ kind: 'unresolved' });
    expect(buildEnglishFillSpec({
      subject: 'english', kind: 'fill', sentence: 'My name is ___ and I am ___ years old.', options: [], answer: 'Tom',
    })).toEqual({ kind: 'unresolved' });
    expect(buildEnglishFillSpec({
      subject: 'english', kind: 'fill', sentence: 'Complete: sou___', options: [], answer: 'banana',
    })).toEqual({ kind: 'unresolved' });
  });

  it('treats negation, competing guesses, and noisy uncertain interpretations as confirm-first, never false misses', () => {
    const soup = mkFill('Look and complete: sou___', 'p', ['soup']);
    expect(answerIn(soup, 'not p')).toBeNull();
    expect(answerIn(soup, '不是 b')).toBeNull();
    expect(answerIn(soup, 'p or b')).toBeNull();
    expect(answerIn(soup, 'p 还是 b')).toBeNull();
    expect(assessReadingAnswer(soup, 'p or b')).toMatchObject({ kind: 'confirm', reason: 'ambiguous' });
    expect(assessReadingAnswer(soup, 'not p')).toMatchObject({ kind: 'confirm', reason: 'negated' });
    expect(assessReadingAnswer(soup, 'bee')).toMatchObject({ kind: 'confirm', reason: 'uncertain' });
    expect(assessReadingAnswer(soup, 'before 是什么意思，是 orange 吗')).toEqual({ kind: 'none' });
  });
});
