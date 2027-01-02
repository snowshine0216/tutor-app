import { it, expect } from 'vitest';
import type { Entry } from '@tutor/shared';
import { fakeProvider } from './fake';
import { makeWorksheet, worksheetIntro } from './worksheet';

const entries: Entry[] = [1, 2, 3].map(id => ({ id, subject: 'math', topic: `知识点${id}`, note: `熟悉方法${id}`, pitfalls: `易错点${id}`, grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-01', state: 'learned', updated: 1 }));
const replies = entries.map(({ id }) => JSON.stringify({ items: [1, 2, 3, 4].map(n => ({
  level: 5 + n % 2, q_zh: `${n}+${id}=?`, q_en: '', answer: String(n + id), choices: [], check: { kind: 'arith', expr: `${n}+${id}` },
})) }));
it('covers every selected topic with twelve questions and preserves stable associations', { meta: { guards: ['R46.1'] } }, async () => {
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
it('supports fifty questions using batches of at most six and concise topic metadata', { meta: { guards: ['R46.2'] } }, async () => {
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
it('T69 (R54): a printed example that solves a question on the sheet is dropped; other true examples stay', { meta: { guards: ['R54.1'] } }, () => {
  const input = [{ ...entries[0], note: '3+4=7。2+6=8' }];
  const intro = worksheetIntro(input, { subject: 'math', includeExamples: true }, [{ level: 1, answer: '7', q_zh: '3+4=?', q_en: '', choices: [] }]);
  expect(intro[0].body).toBe('2+6=8');
});
it('T69 (R54): familiar methods are used by default in the prompt, as in the introduction', { meta: { guards: ['R54.2'] } }, async () => {
  const provider = fakeProvider([replies[0]]);
  await makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date() }, [entries[0]], { subject: 'math', count: 4 }, []);
  expect(provider.calls[0].prompt).toContain('熟悉方法1');
});

it('R94: English worksheet coordinates diversity and no-options across topics and keeps intro Chinese-free', { meta: { guards: ['R94.6'] } }, async () => {
  const enEntries: Entry[] = [
    { id: 10, subject: 'english', topic: 'Food – orange, bread, dumplings', note: 'I like bread. 我喜欢面包。', pitfalls: 'dumplings 容易漏写 s', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-01', state: 'learned', updated: 1 },
    { id: 11, subject: 'english', topic: 'My toys – car, robot, doll', note: 'This is a car.', pitfalls: 'car 和 cat 分不清', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-01', state: 'learned', updated: 1 },
  ];
  const req = '1. no more Chinese in the worksheet 2. Diversify the questions, to include 1) filling blanks - with or without options provided 2) dialogue - without or without options provided 3) Reading 4) spelling';
  const batch1 = JSON.stringify({ items: [
    { level: 1, q_zh: '', q_en: 'Fill in the blank: I like to eat ___ for breakfast.', answer: 'bread', choices: [], check: { kind: 'none' }, hint_en: 'It is baked.' },
    { level: 2, q_zh: '', q_en: 'A: Do you want an orange?\nB: Yes, ___!', answer: 'please', choices: ['please', 'car', 'robot'], check: { kind: 'none' }, hint_en: 'Be polite.' },
  ] });
  const batch2 = JSON.stringify({ items: [
    { level: 3, q_zh: '', q_en: 'Ben has a red car. He plays with his robot too.\nWhat color is Ben\'s car?', answer: 'red', choices: [], check: { kind: 'none' }, hint_en: 'Look at sentence one.' },
    { level: 4, q_zh: '', q_en: 'Spell the word for 🚗: c __ r', answer: 'a', choices: [], check: { kind: 'none' }, hint_en: 'Think of the middle vowel.' },
  ] });
  const provider = fakeProvider([batch1, batch2]);
  const set = await makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date() }, enEntries,
    { subject: 'english', count: 4, difficulty: 'progressive', requirements: req, includeSummary: true, includeHints: true, usePitfalls: true, useMethods: true }, []);
  expect(set.items).toHaveLength(4);
  expect(set.skill).toBe('English Practice Worksheet');
  expect(set.items.some((it) => it.choices.length === 0)).toBe(true);
  expect(provider.calls[0].prompt).toMatch(/Batch assignment/i);
  expect(provider.calls[1].prompt).toMatch(/Batch assignment/i);
  for (const part of set.intro) {
    expect(part.title).not.toMatch(/[\u4e00-\u9fff]/);
    expect(part.body).not.toMatch(/[\u4e00-\u9fff]/);
  }
});

it('R94: whole-sheet repair runs when multi-topic batches miss a requested question type across the full sheet', async () => {
  const enEntries: Entry[] = [
    { id: 10, subject: 'english', topic: 'Food – bread, salad', note: '', pitfalls: '', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-01', state: 'learned', updated: 1 },
    { id: 11, subject: 'english', topic: 'My toys – car, robot', note: '', pitfalls: '', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '2026-12-01', state: 'learned', updated: 1 },
  ];
  const req = 'no Chinese; include fill-in-the-blank (with or without options), dialogue, reading, spelling';
  const batch1 = JSON.stringify({ items: [
    { level: 1, q_zh: '', q_en: 'Fill in the blank: I like ___ for lunch.', answer: 'salad', choices: [], check: { kind: 'none' } },
    { level: 2, q_zh: '', q_en: 'A: What do you want?\nB: I want ___.', answer: 'bread', choices: ['bread', 'car', 'doll'], check: { kind: 'none' } },
  ] });
  const badBatch2 = JSON.stringify({ items: [
    { level: 3, q_zh: '', q_en: 'Write the missing letter: c __ r', answer: 'a', choices: [], check: { kind: 'none' } },
    { level: 4, q_zh: '', q_en: 'Write the missing letter: r __ bot', answer: 'o', choices: ['o', 'a', 'e'], check: { kind: 'none' } },
  ] });
  const repairedBatch2 = JSON.stringify({ items: [
    { level: 3, q_zh: '', q_en: 'Ben has a red car. He likes his robot.\nWhat color is Ben\'s car?', answer: 'red', choices: [], check: { kind: 'none' } },
    { level: 4, q_zh: '', q_en: 'Write the missing letter: c __ r', answer: 'a', choices: [], check: { kind: 'none' } },
  ] });
  const provider = fakeProvider([batch1, badBatch2, repairedBatch2]);
  const set = await makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date() }, enEntries,
    { subject: 'english', count: 4, requirements: req }, []);
  expect(provider.calls).toHaveLength(3);
  expect(provider.calls[2].prompt).toMatch(/Full-worksheet repair.*reading/i);
  expect(set.items.some((it) => it.q_en.includes('Ben has a red car'))).toBe(true);
});

it('R94: strips vocabulary list from intro heading when it would leak a spelling answer', () => {
  const school = { id: 4, subject: 'english' as const, topic: 'My school – hoop, shelves, jungle gym, markers', note: 'Use this for one and these for many.', pitfalls: '', learnedOn: '2026-12-01', state: 'learned' as const, updated: 1 };
  const items = [{ level: 1, knowledgeId: 4, q_zh: '', q_en: 'Write the whole word: m _ r k _ r s', answer: 'markers', choices: [], hint_en: 'Listen for the vowel sounds.' }];
  const intro = worksheetIntro([school], { subject: 'english', includeSummary: true, includeHints: true, useMethods: true }, items);
  expect(intro.map((p) => p.body).join('\n')).not.toContain('markers');
  expect(intro[0].body).toContain('My school');
});

it('B14: rejects a whole-worksheet repair that still omits the requested reading type', { meta: { guards: ['R106.1'] } }, async () => {
  const first = [
    { level: 1, q_en: 'Fill in the blank: I eat ___ for lunch.', answer: 'salad', choices: [] },
    { level: 2, q_en: 'A: What do you want?\nB: I want ___.', answer: 'bread', choices: ['bread', 'car'] },
  ];
  const last = [
    { level: 3, q_en: 'Write the missing letter: c __ r', answer: 'a', choices: [] },
    { level: 4, q_en: 'Write the missing letter: r __ bot', answer: 'o', choices: [] },
  ];
  const provider = fakeProvider([JSON.stringify({ items: first }), JSON.stringify({ items: last })]);
  await expect(makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date() }, entries.slice(0, 2),
    { subject: 'english', count: 4, requirements: 'include fill-in-the-blank, dialogue, reading, spelling' }, []))
    .rejects.toMatchObject({ code: 'no_items', message: expect.stringContaining('reading') });
  expect(provider.calls).toHaveLength(3);
});

it('B14: a single batch cannot close with repeated templates or forbidden options', async () => {
  const items = [1, 2, 3, 4].map(n => ({ level: 1, q_en: `Fill in the blank ${n}: I eat ___.`, answer: 'bread', choices: ['bread', 'car'] }));
  const provider = fakeProvider([JSON.stringify({ items })]);
  await expect(makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date() }, entries.slice(0, 1),
    { subject: 'english', count: 4, requirements: 'all without options; English only' }, []))
    .rejects.toMatchObject({ code: 'no_items' });
  expect(provider.calls).toHaveLength(2);
});

it('B14: invalid worksheet counts and empty selections fail before model calls', async () => {
  for (const [selected, count] of [[[], 6], [entries, 0], [entries, 1.5]] as const) {
    const provider = fakeProvider([]);
    await expect(makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date() }, selected, { subject: 'math', count }, []))
      .rejects.toMatchObject({ code: 'no_items' });
    expect(provider.calls).toHaveLength(0);
  }
});

it('B14: a valid single English batch keeps exact count and language, options and requested variety constraints', async () => {
  const items = [
    { level: 1, q_en: 'Fill in the blank: I eat ___ for lunch.', answer: 'bread', choices: [] },
    { level: 2, q_en: 'A: What do you want?\nB: I want ___.', answer: 'salad', choices: [] },
    { level: 3, q_en: 'Ben has a red car. He likes his robot. What color is his car?', answer: 'red', choices: [] },
    { level: 4, q_en: 'Write the missing letter: c __ r', answer: 'a', choices: [] },
  ];
  const requirements = 'English only; all without options; include fill in the blank, dialogue, reading, spelling';
  const deps = (provider: ReturnType<typeof fakeProvider>) => ({ provider, effort: 'off' as const, record: () => {}, now: () => new Date() });
  const provider = fakeProvider([JSON.stringify({ items })]);
  const result = await makeWorksheet(deps(provider), entries.slice(0, 1), { subject: 'english', count: 4, requirements }, []);
  expect(result.items).toHaveLength(4);
  expect(result.items.every(q => q.q_zh === '' && q.choices.length === 0)).toBe(true);
  expect(provider.calls).toHaveLength(1);
  const forbidden = fakeProvider([JSON.stringify({ items: items.map(q => ({ ...q, choices: [q.answer, 'other'] })) })]);
  await expect(makeWorksheet(deps(forbidden), entries.slice(0, 1), { subject: 'english', count: 4, requirements }, []))
    .rejects.toMatchObject({ code: 'no_items', message: expect.stringContaining('NO options') });
});
