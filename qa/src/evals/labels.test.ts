import { describe, expect, it } from 'vitest';
import { CRITERIA } from './rubric';
import { labelItems, readLabels, readSheet, renderSheet } from './labels';
import type { PracticeRecorded } from './practice-jobs';

const set = (skill: string, k: number): PracticeRecorded => ({
  id: `${skill}#${k}`, kind: 'practice', practice: { subject: 'math', skill }, provider: 'deepseek', model: 'deepseek-flash', effort: 'low',
  calls: [{ text: JSON.stringify({ tip: { zh: '凑十法', examples: [], mistake: '' }, items: [
    { level: 1, q_zh: '9 + 2 = □', q_en: '9 + 2 = □', answer: 11, check: { kind: 'arith', expr: '9+2' }, choices: [], hint_zh: '9 还差几个凑成 10？' },
    { level: 2, q_zh: '8 + 3 = □', q_en: '', answer: 12, check: { kind: 'arith', expr: '8+3' }, choices: [] }, // wrong key: the app drops it
  ] }), usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 }, latencyMs: 1 }],
});
const explained = (sheet: string, k: number): PracticeRecorded => ({
  id: `${sheet}#${k}`, kind: 'explain', explain: { subject: 'math', items: [{ question: '7 + 6 =', student: '12', correct: '13' }, { question: '9 + 9 =', student: '', correct: '18' }] },
  provider: 'deepseek', model: 'deepseek-flash', effort: 'low',
  calls: [{ text: JSON.stringify({ items: [{ i: 0, explain_zh: '先凑十。再加 3。7 + 6 = 13。', hint_zh: '7 还差几？' }, { i: 1, explain_zh: '9 + 9 = 18。' }] }), usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 }, latencyMs: 1 }],
});

describe('CRITERIA: one list for the parent\'s labels and the judge', () => {
  it('has four yes/no questions per kind, each in Chinese for the parent and in English for the judge', () => {
    expect(CRITERIA.practice.map((c) => c.id)).toEqual(['P1', 'P2', 'P3', 'P4']);
    expect(CRITERIA.explain.map((c) => c.id)).toEqual(['E1', 'E2', 'E3', 'E4']);
    expect([...CRITERIA.practice, ...CRITERIA.explain].every((c) => c.zh && c.en)).toBe(true);
  });
});

describe('labelItems: what the parent labels, shown as she would see it', () => {
  const recorded = [set('20以内的进位加法', 1), set('20以内的进位加法', 2), set('找规律', 1), explained('s01-add', 1), explained('s01-add', 2), explained('s04-word-problem', 1)];

  it('takes the first set of each skill and the first explanation of each sheet, numbered p01…, e01…', () => {
    expect(labelItems(recorded).map((x) => `${x.id} ${x.source}`)).toEqual(['p01 20以内的进位加法#1', 'p02 找规律#1', 'e01 s01-add#1', 'e02 s04-word-problem#1']);
  });

  it('a practice set is shown after the app\'s clean-up (a wrong answer key is dropped), with answers and hints', () => {
    const p = labelItems(recorded)[0];
    expect(p.show).toContain('9 + 2 = □');
    expect(p.show).toContain('答案 11');
    expect(p.show).toContain('提示：9 还差几个凑成 10？');
    expect(p.show).not.toContain('8 + 3');
    expect(p.show.match(/9 \+ 2 = □/g)).toHaveLength(1);
  });

  it('an explanation shows the question, what she wrote, the right answer, the explanation and the hint', () => {
    const e = labelItems(recorded)[2];
    expect(e.show).toMatch(/7 \+ 6 =[\s\S]*她写的：12[\s\S]*正确答案：13[\s\S]*先凑十。再加 3。[\s\S]*提示：7 还差几？/);
  });
});

describe('renderSheet / readLabels: the YAML the parent fills in', () => {
  const items = labelItems([set('找规律', 1), explained('s01-add', 1)]);

  it('round-trips: an empty sheet reads as no labels; filled answers read back as true / false', () => {
    const sheet = renderSheet(items);
    expect(readLabels(sheet).filter((l) => l.answer !== null)).toEqual([]);
    const filled = sheet.replace(/P1: ~/, 'P1: yes').replace(/E2: ~/, 'E2: no');
    expect(readLabels(filled).filter((l) => l.answer !== null)).toEqual([
      { item: 'p01', criterion: 'P1', answer: true }, { item: 'e01', criterion: 'E2', answer: false },
    ]);
  });

  it('the sheet explains itself in Chinese and names every criterion', () => {
    const sheet = renderSheet(items);
    expect(sheet).toMatch(/yes.*no/);
    CRITERIA.practice.concat(CRITERIA.explain).forEach((c) => expect(sheet).toContain(c.zh));
  });

  it('names the model that wrote the items and where they came from, and gives the items back', () => {
    const sheet = renderSheet(items, { generator: 'deepseek', from: 'qa/evals/practice/x.replies.json' });
    const r = readSheet(sheet);
    expect(r.generator).toBe('deepseek');
    expect(r.from).toBe('qa/evals/practice/x.replies.json');
    expect(r.items).toEqual(items);
  });

  it('refuses an answer that is not yes / no', () => {
    expect(() => readLabels(renderSheet(items).replace(/P1: ~/, 'P1: maybe'))).toThrow(/p01 P1.*yes or no/);
  });
});
