import { describe, expect, it } from 'vitest';
import { parseLesson, publicLesson, readPrompt } from './reading';

const q = (n: number, more: object = {}) => ({
  n, sentence: `My father's father is my ___. (${n})`, options: ['sister', 'grandfather', 'uncle'],
  keywords: [{ word: 'father', meaning: '爸爸' }], meaning: '爸爸的爸爸是谁？', prompt: '你选哪个？', answer: 'grandfather', ...more,
});
const reply = (o: object) => JSON.stringify({ subject: 'english', points: [], ...o });

describe('parseLesson (D66: every question on the photo)', () => {
  it('keeps every question in printed order with its number and answer key', () => {
    const l = parseLesson(reply({ questions: [q(1), q(2, { answer: 'aunt' }), q(3)] }));
    expect(l.questions.map((x) => [x.n, x.answer])).toEqual([[1, 'grandfather'], [2, 'aunt'], [3, 'grandfather']]);
  });
  it('keeps at most 10 questions', () => {
    expect(parseLesson(reply({ questions: Array.from({ length: 12 }, (_, i) => q(i + 1)) })).questions).toHaveLength(10);
  });
  it('numbers questions by position when the model leaves n out', () => {
    const { n: _a, ...one } = q(1); const { n: _b, ...two } = q(2);
    expect(parseLesson(reply({ questions: [one, two] })).questions.map((x) => x.n)).toEqual([1, 2]);
  });
  it('a one-question reply in the old flat shape is question 1 with no answer key', () => {
    const { n: _n, answer: _a, ...flat } = q(1);
    const l = parseLesson(reply(flat));
    expect(l.questions).toEqual([expect.objectContaining({ n: 1, sentence: flat.sentence, answer: '' })]);
  });
  it('the calculator replaces a wrong maths answer, and drops an impossible one', () => {
    const maths = (answer: string, check: object) => parseLesson(JSON.stringify({ subject: 'math', questions: [{ ...q(1), keywords: [], answer, check }] })).questions[0].answer;
    expect(maths('12', { kind: 'arith', expr: '8+5' })).toBe('13');
    expect(maths('<', { kind: 'compare', left: '9', right: '6+2' })).toBe('>');
    expect(maths('5', { kind: 'arith', expr: '11÷2' })).toBe('');
    expect(maths('grandfather', { kind: 'none' })).toBe('grandfather');
  });
  it('a truncated question or an English page with no key words is unreadable (the call retries)', () => {
    expect(() => parseLesson(reply({ questions: [q(1), q(2, { prompt: '你觉得它大概是' })] }))).toThrow();
    expect(() => parseLesson(reply({ questions: [q(1, { keywords: [] })] }))).toThrow();
    expect(() => parseLesson(reply({ questions: [] }))).toThrow();
  });
});

describe('publicLesson (D66)', () => {
  it('the page and the voice model never get the answer key', () => {
    const keyed = { id: 'x', ...parseLesson(reply({ questions: [q(1, { check: { kind: 'none' } })] })) };
    const shown = JSON.stringify(publicLesson(keyed));
    expect(shown).not.toContain('"answer"');
    expect(shown).not.toContain('"check"');
    expect(publicLesson(keyed).questions[0].options).toEqual(['sister', 'grandfather', 'uncle']);
  });
});

describe('readPrompt (D66)', () => {
  it('asks for every complete question, each with its options, answer and a maths check, and names her focus', () => {
    const p = readPrompt('第 2 题', '');
    expect(p).toContain('"questions"');
    expect(p).toContain('每一道完整的题');
    expect(p).toContain('"answer"');
    expect(p).toContain('"kind":"arith"');
    expect(p).toContain('"第 2 题"');
    expect(p).not.toContain('未指定则读最清楚的第一道完整题');
  });
});
