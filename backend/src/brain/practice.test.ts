import { describe, it, expect } from 'vitest';
import { makePractice } from './practice';
import { fakeProvider } from './fake';
import type { UsageRow } from '../usage/ledger';
import type { BrainDeps } from './call';

const q = (level: number, extra: Record<string, unknown> = {}) => ({
  level, q_zh: `${level}+1=?`, q_en: `${level}+1=?`, answer: String(level + 1), check: { kind: 'arith', expr: `${level}+1` }, choices: [], hint_zh: '数一数', ...extra,
});
const deps = (reply: string) => {
  const rows: UsageRow[] = [];
  const d: BrainDeps = { provider: fakeProvider([reply]), effort: 'off', record: (r) => { rows.push(r); }, now: () => new Date('2026-12-12T02:00:00Z') };
  return { d, rows };
};

describe('makePractice', () => {
  it('returns up to 6 items with calculator-forced answers and logs purpose=practice', async () => {
    const { d, rows } = deps(JSON.stringify({ items: [1, 2, 3, 4, 5, 6, 7].map((l) => q(l)) }));
    const r = await makePractice(d, { subject: 'math', skill: '20以内的进位加法' });
    expect(r.items).toHaveLength(6);
    expect(r.items[0]).toMatchObject({ level: 1, answer: '2' });
    expect(r).toMatchObject({ subject: 'math', skill: '20以内的进位加法', model: 'deepseek-flash' });
    expect(rows.map((x) => x.purpose)).toEqual(['practice']);
    expect(r.tip).toBeNull();
  });
  it('carries the printed tip', async () => {
    const { d } = deps(JSON.stringify({ tip: { zh: '先凑十', examples: ['9 + 1 = 10'] }, items: [1, 2, 3].map((l) => q(l)) }));
    const r = await makePractice(d, { subject: 'math', skill: '加法' });
    expect(r.tip).toEqual({ zh: '先凑十', examples: ['9 + 1 = 10'], mistake: '' });
  });
  it('builds the prompt from a mistake when one is given', async () => {
    const { d } = deps(JSON.stringify({ items: [1, 2, 3].map((l) => q(l)) }));
    await makePractice(d, { subject: 'math', skill: '加法', question: '8 + 5 =', student: '12', correct: '13' });
    expect((d.provider as ReturnType<typeof fakeProvider>).calls[0].prompt).toContain('8 + 5 =');
  });
  it('drops questions whose answer key disagrees with the calculator', async () => {
    const { d } = deps(JSON.stringify({ items: [q(1), q(2), q(3), q(4, { answer: '7' })] }));
    expect((await makePractice(d, { subject: 'math', skill: 'x' })).items.map((i) => i.level)).toEqual([1, 2, 3]);
  });
  it('fewer than 3 usable items is an error', async () => {
    const { d } = deps(JSON.stringify({ items: [q(1), q(2)] }));
    await expect(makePractice(d, { subject: 'math', skill: 'x' })).rejects.toMatchObject({ code: 'no_items' });
  });
});

describe('practice from several mistakes (default after a Check)', () => {
  it('lists every mistake in the prompt', async () => {
    const { d } = deps(JSON.stringify({ items: [1, 2, 3].map((l) => q(l)) }));
    await makePractice(d, { subject: 'math', skill: '20以内的加减法', mistakes: [
      { question: '8 + 5 =', student: '12', correct: '13' }, { question: '15 - 9 =', student: '7', correct: '6' },
    ] });
    const prompt = (d.provider as ReturnType<typeof fakeProvider>).calls[0].prompt;
    expect(prompt).toContain('8 + 5 =');
    expect(prompt).toContain('15 - 9 =');
  });
});
