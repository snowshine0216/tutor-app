import { expect, it } from 'vitest';
import { assessReadingAnswer } from '@tutor/shared';
import { fakeProvider } from './fake';
import { parseLesson, publicLesson, readLesson } from './reading';

const question = (label: string, changes: object = {}) => ({
  label, sentence: 'How many shells?', meaning: '有多少贝壳？', prompt: '你想怎么做？', ...changes,
});
const raw = (questions: unknown[], extra: object = {}) => JSON.stringify({ subject: 'math', questions, ...extra });
const image = { mime: 'image/png', base64: 'photo' };
const read = (provider: ReturnType<typeof fakeProvider>) =>
  readLesson({ provider, effort: 'low', record: () => {}, now: () => new Date() }, image, '');

it('removes the trailing method hint and repairs a non-question prompt without another model call', { meta: { guards: ['R344.1'] } }, async () => {
  const provider = fakeProvider([raw([question('19', { prompt: '一共有几个？（先把 6 和 7 加起来）' }), question('20', { prompt: '把这些数加起来。' })])]);
  const result = await read(provider);
  expect(result.questions.map(q => q.prompt)).toEqual(['一共有几个？', '你想先试一试吗？']);
  expect(provider.calls).toHaveLength(1);
});

it('clamps knowledge boxes, meaning, keywords and option counts and drops invalid boxes and keywords', { meta: { guards: ['R344.2'] } }, () => {
  const points = [{ text: '知识'.repeat(800), explain: '解释'.repeat(300) }, { text: 3, explain: '' }];
  const long = 'a'.repeat(60);
  const keywords = [{ word: null, meaning: 'bad' }, { word: `${long}${'a'.repeat(10)}`, meaning: 'b'.repeat(120) },
    { word: 'one', meaning: '一' }, { word: 'two', meaning: '二' }, { word: 'three', meaning: '三' }, { word: 'four', meaning: '四' }];
  const options = Array.from({ length: 33 }, (_, i) => String(i));
  const result = parseLesson(raw([question('1', { sentence: `${long} one two three four`, keywords, options, meaning: '字'.repeat(420) }), question('2')], { points }));
  expect(result.points?.map(p => [p.text.length, p.explain.length])).toEqual([[1500, 500]]);
  expect(result.questions[0].meaning).toHaveLength(400);
  expect(result.questions[0].keywords).toEqual([
    { word: long, meaning: 'b'.repeat(100) }, { word: 'one', meaning: '一' }, { word: 'two', meaning: '二' },
    { word: 'three', meaning: '三' }, { word: 'four', meaning: '四' },
  ]);
  expect(result.questions[0].options).toEqual(options.slice(0, 30));
});

it('repairs absent teaching fields and names all questions that cannot be safely transcribed', { meta: { guards: ['R344.3'] } }, async () => {
  const questions = [question('1'), question('2', { meaning: null, prompt: null }), question('3', { sentence: '' }),
    question('4', { kind: 'match', options: [] }), question('5', { sentence: 'a'.repeat(401) }),
    question('6', { options: ['B'.repeat(181)] })];
  const provider = fakeProvider([raw(questions, { visibleLabels: questions.map(q => q.label) })]);
  const result = await read(provider);
  expect(publicLesson(result).skipped).toEqual(['3', '4', '5', '6']);
  expect(result.questions.map(q => q.label)).toEqual(['1', '2']);
  expect(result.questions[1]).toMatchObject({ meaning: '我们一起看看这题在问什么。', prompt: '你想先试一试吗？' });
  expect(provider.calls).toHaveLength(1);
});

it('retains the other N−1 questions when one transcription is corrupt', { meta: { guards: ['R345.1', 'R354.2'] } }, () => {
  const corruptions = [null, 4, '', 'x'.repeat(401)];
  for (let count = 2; count <= 15; count++) {
    const labels = Array.from({ length: count }, (_, i) => String(19 + i));
    const cases = labels.flatMap((label, i) => corruptions.map(sentence => ({ label, i, sentence })));
    for (const bad of cases) {
      const questions = labels.map((label, i) => i === bad.i ? question(label, { sentence: bad.sentence }) : question(label));
      const result = parseLesson(raw(questions, { visibleLabels: labels }));
      expect(result.questions.map(q => q.label)).toEqual(labels.filter(label => label !== bad.label));
      expect(result.skipped).toEqual([bad.label]);
    }
  }
});

it('retries an inventory mismatch once and returns the readable questions if it persists', { meta: { guards: ['R345.2'] } }, async () => {
  const partial = raw([question('19'), question('21')], { visibleLabels: ['19', '20', '21'] });
  const provider = fakeProvider([partial, partial]);
  const result = await read(provider);
  expect(result.questions.map(q => q.label)).toEqual(['19', '21']);
  expect(result.skipped).toEqual(['20']);
  expect(provider.calls).toHaveLength(2);
});

it('accepts a corrected inventory and reports excess paper labels after the first thirty', { meta: { guards: ['R345.3'] } }, async () => {
  const labels = Array.from({ length: 32 }, (_, i) => String(19 + i));
  const provider = fakeProvider([raw([question('19')], { visibleLabels: labels }), raw(labels.slice(0, 30).map(l => question(l)), { visibleLabels: labels })]);
  const result = await read(provider);
  expect(result.questions.map(q => q.label)).toEqual(labels.slice(0, 30));
  expect(result.skipped).toEqual(labels.slice(30));
  expect(provider.calls).toHaveLength(2);
});

it('names questions exceeding the cap even without a separate inventory', { meta: { guards: ['R345.4'] } }, () => {
  const result = parseLesson(raw(Array.from({ length: 31 }, (_, i) => question(String(19 + i)))));
  expect(result.questions).toHaveLength(30);
  expect(result.skipped).toEqual(['49']);
});

it('keeps the first thirty paper labels even when the retried extraction is reordered', { meta: { guards: ['R345.5'] } }, async () => {
  const labels = Array.from({ length: 32 }, (_, i) => String(19 + i));
  const response = raw(labels.toReversed().map(l => question(l)), { visibleLabels: labels });
  const result = await read(fakeProvider([response]));
  expect(result.questions.map(q => q.label)).toEqual(labels.slice(0, 30));
  expect(result.skipped).toEqual(labels.slice(30));
});

it('uses the paper inventory for a wholly corrupt question at an otherwise aligned position', { meta: { guards: ['R345.6'] } }, () => {
  const result = parseLesson(raw([question('19'), null, question('21')], { visibleLabels: ['19', '20', '21'] }));
  expect(result.questions.map(q => q.label)).toEqual(['19', '21']);
  expect(result.skipped).toEqual(['20']);
});

it('keeps the readable first attempt when the inventory retry hits a provider error', { meta: { guards: ['R345.7'] } }, async () => {
  const response = raw([question('19')], { visibleLabels: ['19', '20'] });
  const provider = fakeProvider([response, new Error('busy')]);
  const result = await read(provider);
  expect(result.questions.map(q => q.label)).toEqual(['19']);
  expect(result.skipped).toEqual(['20']);
  expect(provider.calls).toHaveLength(2);
});

it('treats an empty visible inventory as a mismatch and keeps the readable questions after retry', { meta: { guards: ['R345.8'] } }, async () => {
  const response = raw([question('19')], { visibleLabels: [] });
  expect(() => parseLesson(response)).toThrow('题号和题目未能一一对应');
  const provider = fakeProvider([response]);
  expect((await read(provider)).questions.map(q => q.label)).toEqual(['19']);
  expect(provider.calls).toHaveLength(2);
});

it('keeps every question when the model writes null for choices or labels, or capitalises the subject', { meta: { guards: ['R359.1'] } }, async () => {
  const provider = fakeProvider([raw([question('1', { options: null }), question('2')], { subject: 'Math', visibleLabels: null })]);
  const result = await read(provider);
  expect(result.questions.map(q => [q.label, q.options])).toEqual([['1', []], ['2', []]]);
  expect(result.skipped).toBeUndefined();
  expect(provider.calls).toHaveLength(1);
});

it('names only the paper label of an unlabelled question whose text is unusable', { meta: { guards: ['R359.2'] } }, () => {
  for (const sentence of ['   ', 'x'.repeat(401)]) {
    const result = parseLesson(raw([question('19'), { ...question('20'), label: undefined, sentence }, question('21')], { visibleLabels: ['19', '20', '21'] }));
    expect(result.questions.map(q => q.label)).toEqual(['19', '21']);
    expect(result.skipped).toEqual(['20']);
  }
});

it('shows a choice question that came without its choices, but never marks it', { meta: { guards: ['R359.5'] } }, () => {
  for (const options of [null, [], undefined]) {
    const result = parseLesson(raw([question('1', { kind: 'choose', answer: 'red', options }), question('2')]));
    expect(result.questions.map(q => q.label)).toEqual(['1', '2']);
    expect(result.questions[0]).toMatchObject({ answer: '', answerSpec: { kind: 'unresolved' } });
    const sum = parseLesson(raw([question('1', { kind: 'choose', options, answer: '②', check: { kind: 'arith', expr: '2+2' } })])); // her "2" may mean choice ②
    expect(sum.questions[0]).toMatchObject({ answer: '', answerSpec: { kind: 'unresolved' } });
    expect(assessReadingAnswer(sum.questions[0], '2').kind).not.toBe('verdict');
  }
});

it('names only the paper label of an unlabelled question damaged outside its text', { meta: { guards: ['R359.6'] } }, () => {
  const match = { ...question('20'), label: undefined, kind: 'match', options: null };
  const result = parseLesson(raw([question('19'), match, question('21')], { visibleLabels: ['19', '20', '21'] }));
  expect(result.skipped).toEqual(['20']);
});
