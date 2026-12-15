import { describe, expect, it } from 'vitest';
import { askLesson, parseLesson, publicLesson, readPrompt, verdictRule } from './reading';
import { fakeProvider } from './fake';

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
  it('an odd answer key never sinks the read: too long or not text means no key', () => {
    const l = parseLesson(reply({ questions: [q(1, { answer: '长'.repeat(300) }), q(2, { answer: { x: 1 } })] }));
    expect(l.questions.map((x) => x.answer)).toEqual(['', '']);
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

describe('verdictRule (D69: how to explain a checked answer)', () => {
  const options = ['sister', 'grandfather', 'uncle'];
  it('right: praise and say why it fits', () => {
    const r = verdictRule({ answer: 'grandfather', right: true, correct: 'grandfather' }, options, false);
    expect(r).toMatch(/答对了[^\n]*为什么/);
    expect(r).not.toContain('每个选项');
  });
  it('wrong: why hers does not fit, why the right one does, then every option', () => {
    const r = verdictRule({ answer: 'uncle', right: false, correct: 'grandfather' }, options, false);
    expect(r).toMatch(/“uncle”[^\n]*不对[^\n]*“grandfather”[^\n]*对/);
    expect(r).toMatch(/每个选项[^\n]*sister \/ grandfather \/ uncle/);
  });
  it('an English question is explained in simple English, Chinese only when she does not understand', () => {
    expect(verdictRule({ answer: 'uncle', right: false, correct: 'grandfather' }, options, true)).toMatch(/简单的英语[^\n]*听不懂[^\n]*中文/);
  });
});

describe('askLesson (D69: the text follow-up checks her answer by code)', () => {
  const keyed = { id: 'r1', ...parseLesson(reply({ questions: [q(1), q(2, { sentence: "This is my father's sister. She is my ___.", options: ['aunt', 'uncle', 'cousin'], answer: 'aunt' })] })) };
  const ask = async (question: string, n?: number) => {
    const provider = fakeProvider(['{"reply":"Yes! Shall we do the next one?"}']);
    await askLesson({ provider, effort: 'off', now: () => new Date(), record: () => undefined }, { lesson: keyed, turns: [] }, question, '', n);
    return provider.calls[0].prompt;
  };
  it('her answer gets the verdict from code, and the prompt never holds the answer key otherwise', async () => {
    const p = await ask('Is that correct to select grandfather?', 1);
    expect(p).toContain('代码已经核对');
    expect(p).toContain('"right":true');
    expect(await ask('uncle 对吗？', 2)).toMatch(/“uncle”[^\n]*不对[^\n]*“aunt”/);
  });
  it('a help question gets no verdict and no answer key', async () => {
    const p = await ask('what does uncle mean?', 1);
    expect(p).not.toContain('代码已经核对');
    expect(p).not.toContain('"answer"');
    expect(p).toMatch(/不要告诉她选哪一个/);
  });
  it('an English page is explained in simple English first', async () => {
    expect(await ask('what does uncle mean?', 1)).toMatch(/英语题[^\n]*简单的英语[^\n]*听不懂[^\n]*中文/);
  });
});
