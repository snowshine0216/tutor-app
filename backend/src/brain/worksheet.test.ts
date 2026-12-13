import { it, expect } from 'vitest';
import type { Entry } from '@tutor/shared';
import { fakeProvider } from './fake';
import { makeWorksheet, worksheetIntro } from './worksheet';

const entries: Entry[] = [1, 2, 3].map(id => ({ id, subject: 'math', topic: `知识点${id}`, note: `熟悉方法${id}`, pitfalls: `易错点${id}`, learnedOn: '2026-12-01', state: 'learned', updated: 1 }));
const replies = entries.map(({ id }) => JSON.stringify({ items: [1, 2, 3, 4].map(n => ({
  level: 5 + n % 2, q_zh: `${n}+${id}=?`, q_en: '', answer: String(n + id), choices: [], check: { kind: 'arith', expr: `${n}+${id}` },
})) }));
it('covers every selected topic with twelve questions and preserves stable associations', async () => {
  const provider = fakeProvider(replies);
  const set = await makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date() }, entries,
    { subject: 'math', count: 12, difficulty: 'challenge', requirements: '数字控制在20以内', useMethods: true, usePitfalls: true, useMistakes: true, includeSummary: true, includeHints: true },
    entries.map(k => ({ question: `old error${k.id}`, knowledgeId: k.id, student: '4', correct: '5' })));
  expect(set.items).toHaveLength(12);
  expect(set.items.map(it => it.knowledgeId)).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]);
  expect(set.items.map(it => it.topic)).toContain('知识点3');
  expect(set.tip).toBeNull();
  expect(set.intro.map(it => it.title)).toEqual(['知识点总结', '解题方法提示']);
  for (const [index, call] of provider.calls.entries()) {
    expect(call.prompt).toContain(`熟悉方法${index + 1}`);
    expect(call.prompt).toContain(`易错点${index + 1}`);
    expect(call.prompt).toContain(`old error${index + 1}`);
    expect(call.prompt).not.toContain(`old error${index === 0 ? 2 : 1}`);
    expect(call.prompt).toContain('challenge');
    expect(call.prompt).toContain('数字控制在20以内');
  }
});
it('omits disabled parent context and supports an uneven topic distribution', async () => {
  const provider = fakeProvider(replies);
  const set = await makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date() }, entries,
    { subject: 'math', count: 10, useMethods: false }, [{ question: 'old error' }]);
  expect(set.items.map(it => it.knowledgeId)).toEqual([1, 1, 1, 1, 2, 2, 2, 3, 3, 3]);
  expect(set.intro).toEqual([]);
  for (const call of provider.calls) {
    expect(call.prompt).not.toContain('熟悉方法');
    expect(call.prompt).not.toContain('易错点');
    expect(call.prompt).not.toContain('old error');
  }
});
it('prints optional examples separately from hints', () => {
  const intro = worksheetIntro(entries, { subject: 'math', includeExamples: true });
  expect(intro).toHaveLength(3);
  expect(intro[0]).toEqual({ title: '示例讲解 · 知识点1', body: '熟悉方法1' });
});
it('supports fifty questions using batches of at most six and concise topic metadata', async () => {
  const varied = Array.from({ length: 6 }, (_, i) => ({ level: i + 1, q_zh: i % 3 === 0 ? `${i}+1=?` : i % 3 === 1 ? `□+1=${i + 2}` : `小猫有${i}条鱼，又得到1条，一共有几条？`, q_en: '', answer: String(i + 1), choices: [], check: { kind: 'arith', expr: `${i}+1` } }));
  const provider = fakeProvider(Array.from({ length: 9 }, (_, batch) => JSON.stringify({ items: varied.map(it => ({ ...it, q_zh: `第${batch + 1}组：${it.q_zh}` })) })));
  const long = { ...entries[0], topic: '加法'.repeat(2500), note: '先画十格框。'.repeat(1000), pitfalls: '看清题目。'.repeat(800) };
  const set = await makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date() }, [long], { subject: 'math', count: 50, useMethods: true, usePitfalls: true }, []);
  expect(set.items).toHaveLength(50);
  expect(provider.calls).toHaveLength(9);
  expect(provider.calls.every(c => /^Make [1-6] practice questions/.test(c.prompt))).toBe(true);
  expect(set.skill.length).toBeLessThanOrEqual(80);
  expect(set.items.every(it => (it.topic?.length ?? 0) <= 80)).toBe(true);
  expect(provider.calls[0].prompt).toContain(long.note);
});
it('keeps topic-specific hint methods while dropping equations and leaked answers', () => {
  const input = [{ ...entries[0], note: '先画十格框。答案是7。3+4=7。' }];
  const hints = worksheetIntro(input, { subject: 'math', includeHints: true }, [{ level: 1, answer: '7', q_zh: '3+4=?', q_en: '', choices: [] }]);
  expect(hints[0].body).toContain('知识点1：先画十格框');
  expect(hints[0].body).not.toContain('答案是7');
  expect(hints[0].body).not.toContain('3+4=7');
});
it('keeps the introduction short, deduplicates pasted methods and respects excluded methods', () => {
  const long = { ...entries[0], topic: '相差\n' + '复习'.repeat(800), note: '摆小球。'.repeat(500), pitfalls: '算反了。'.repeat(100) };
  const intro = worksheetIntro([long], { subject: 'math', includeSummary: true, usePitfalls: true, includeHints: true, useMethods: false });
  expect(intro[0].body.length).toBeLessThan(400);
  expect(intro[1].body).not.toContain('摆小球');
  const example = worksheetIntro([long], { subject: 'math', includeExamples: true });
  expect(example[0].body).toBe('摆小球');
});

it('retries repeated questions across topics and orders a progressive sheet by difficulty', async () => {
  const question = (n: number, level: number) => JSON.stringify({ items: [{ q_zh: n + '+1=?', answer: String(n + 1), level, choices: [] }] });
  const provider = fakeProvider([question(3, 5), question(3, 5), question(1, 1)]);
  const set = await makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date() }, entries.slice(0, 2),
    { subject: 'math', count: 2, difficulty: 'progressive' }, []);
  expect(provider.calls).toHaveLength(3);
  expect(set.items.map(it => it.q_zh)).toEqual(['1+1=?', '3+1=?']);
  expect(set.items.map(it => it.knowledgeId)).toEqual([2, 1]);
});
it('T69 (R54): a printed example that solves a question on the sheet is dropped; other true examples stay', () => {
  const input = [{ ...entries[0], note: '3+4=7。2+6=8' }];
  const intro = worksheetIntro(input, { subject: 'math', includeExamples: true }, [{ level: 1, answer: '7', q_zh: '3+4=?', q_en: '', choices: [] }]);
  expect(intro[0].body).toBe('2+6=8');
});
it('T69 (R54): familiar methods are used by default in the prompt, as in the introduction', async () => {
  const provider = fakeProvider([replies[0]]);
  await makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date() }, [entries[0]], { subject: 'math', count: 4 }, []);
  expect(provider.calls[0].prompt).toContain('熟悉方法1');
});
