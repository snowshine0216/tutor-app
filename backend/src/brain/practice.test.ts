import { describe, it, expect } from 'vitest';
import { makePractice } from './practice';
import { fakeProvider } from './fake';
import type { UsageRow } from '../usage/ledger';
import type { BrainDeps } from './call';

const q = (level: number, extra: Record<string, unknown> = {}) => ({
  level, q_zh: `${level}+1=?`, q_en: `${level}+1=?`, answer: String(level + 1), check: { kind: 'arith', expr: `${level}+1` }, choices: [], hint_zh: '数一数', ...extra,
});
const varied = (level: number) => q(level, { q_zh: level % 3 === 1 ? `${level}+1=?` : level % 3 === 2 ? `□+1=${level + 2}` : `小猫有${level}条鱼，又得到1条，一共有几条？`, q_en: '' });
const deps = (reply: string) => {
  const rows: UsageRow[] = [];
  const d: BrainDeps = { provider: fakeProvider([reply]), effort: 'off', record: (r) => { rows.push(r); }, now: () => new Date('2026-12-12T02:00:00Z') };
  return { d, rows };
};

describe('makePractice', () => {
  it('retries a worksheet that only swaps numbers and rejects another repeated worksheet', { meta: { guards: ['R42.2'] } }, async () => {
    const { d } = deps(JSON.stringify({ items: [1, 2, 3, 4, 5, 6].map((l) => q(l)) }));
    await expect(makePractice(d, { subject: 'math', skill: '加法' })).rejects.toMatchObject({ code: 'no_items' });
    expect((d.provider as ReturnType<typeof fakeProvider>).calls).toHaveLength(2);
  });
  it('returns up to 6 items with calculator-forced answers and logs purpose=practice', async () => {
    const { d, rows } = deps(JSON.stringify({ items: [1, 2, 3, 4, 5, 6, 7].map(varied) }));
    const r = await makePractice(d, { subject: 'math', skill: '20以内的进位加法' });
    expect(r.items).toHaveLength(6);
    expect(r.items[0]).toMatchObject({ level: 1, answer: '2' });
    expect(r).toMatchObject({ subject: 'math', skill: '20以内的进位加法', model: 'deepseek-flash' });
    expect(rows.map((x) => x.purpose)).toEqual(['practice']);
    expect(r.tip).toBeNull();
  });
  it('uses the successful varied retry and keeps calculator checks', async () => {
    const { d } = deps('');
    d.provider = fakeProvider([JSON.stringify({ items: [1, 2, 3, 4, 5, 6].map((l) => q(l)) }), JSON.stringify({ items: [1, 2, 3, 4, 5, 6].map(varied) })]);
    const set = await makePractice(d, { subject: 'math', skill: '加法' });
    expect(set.items).toHaveLength(6);
    expect(set.items.map((x) => x.answer)).toEqual(['2', '3', '4', '5', '6', '7']);
  });
  it('treats an unfamiliar word as a learning topic without inventing a mistake', async () => {
    const enItems = [
      { level: 1, q_zh: '', q_en: 'Fill in the blank: The dog is very ___.', answer: 'brave', check: { kind: 'none' }, choices: [], hint_en: 'Think of the new word.' },
      { level: 2, q_zh: '', q_en: 'A: Are you scared?\nB: No, I am ___!', answer: 'brave', check: { kind: 'none' }, choices: ['brave', 'sad', 'small'], hint_en: 'Opposite of scared.' },
      { level: 3, q_zh: '', q_en: 'Sam sees a big spider. He does not cry. He is brave.\nHow does Sam feel?', answer: 'brave', check: { kind: 'none' }, choices: [], hint_en: 'Check the last sentence.' },
      { level: 4, q_zh: '', q_en: 'Write the missing letter: b r __ v e', answer: 'a', check: { kind: 'none' }, choices: [], hint_en: 'Say the word slowly.' },
      { level: 5, q_zh: '', q_en: 'A: Who is brave in the story?\nB: ___ is brave.', answer: 'Sam', check: { kind: 'none' }, choices: ['Sam', 'Cat', 'Dog'], hint_en: 'Read the name.' },
      { level: 6, q_zh: '', q_en: 'Choose the word that means not afraid.', answer: 'brave', check: { kind: 'none' }, choices: ['brave', 'sleepy', 'cold'], hint_en: 'Think of the meaning.' },
    ];
    const { d } = deps(JSON.stringify({ items: enItems }));
    await makePractice(d, { subject: 'english', skill: '常用词 Sight words', focus: 'brave' });
    const prompt = (d.provider as ReturnType<typeof fakeProvider>).calls[0].prompt;
    expect(prompt).toContain('brave');
    expect(prompt).not.toContain('They just got this wrong');
  });
  it('carries the printed tip', async () => {
    const { d } = deps(JSON.stringify({ tip: { zh: '先凑十', examples: ['9 + 1 = 10'] }, items: [1, 2, 3, 4, 5, 6].map(varied) }));
    const r = await makePractice(d, { subject: 'math', skill: '加法' });
    expect(r.tip).toEqual({ zh: '先凑十', examples: ['9 + 1 = 10'], mistake: '' });
  });
  it('builds the prompt from a mistake when one is given', async () => {
    const { d } = deps(JSON.stringify({ items: [1, 2, 3, 4, 5, 6].map(varied) }));
    await makePractice(d, { subject: 'math', skill: '加法', question: '8 + 5 =', student: '12', correct: '13' });
    expect((d.provider as ReturnType<typeof fakeProvider>).calls[0].prompt).toContain('8 + 5 =');
  });
  it('drops questions whose answer key disagrees with the calculator', { meta: { guards: ['R5.1'] } }, async () => {
    const { d } = deps(JSON.stringify({ items: [varied(1), varied(2), q(3, { answer: '7' }), ...[3, 4, 5, 6].map(varied)] }));
    expect((await makePractice(d, { subject: 'math', skill: 'x' })).items.map((i) => i.level)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('fewer than 6 usable items after retry is an error', async () => {
    const { d } = deps(JSON.stringify({ items: [1, 2, 3, 4, 5].map(varied) }));
    await expect(makePractice(d, { subject: 'math', skill: 'x' })).rejects.toMatchObject({ code: 'no_items' });
  });
});

describe('practice from several mistakes (default after a Check)', () => {
  it('lists every mistake in the prompt', async () => {
    const { d } = deps(JSON.stringify({ items: [1, 2, 3, 4, 5, 6].map(varied) }));
    await makePractice(d, { subject: 'math', skill: '20以内的加减法', mistakes: [
      { question: '8 + 5 =', student: '12', correct: '13' }, { question: '15 - 9 =', student: '7', correct: '6' },
    ] });
    const prompt = (d.provider as ReturnType<typeof fakeProvider>).calls[0].prompt;
    expect(prompt).toContain('8 + 5 =');
    expect(prompt).toContain('15 - 9 =');
  });
});

describe('R94: English no-Chinese, no-options and custom requirement enforcement', () => {
  const diverseEn = [
    { level: 1, q_zh: '', q_en: 'Fill in the blank: I eat ___ for breakfast.', answer: 'bread', check: { kind: 'none' }, choices: [], hint_zh: '', hint_en: 'Think of a bakery food.' },
    { level: 2, q_zh: '', q_en: 'A: What do you want?\nB: I want some ___.', answer: 'salad', check: { kind: 'none' }, choices: ['salad', 'car', 'doll'], hint_zh: '', hint_en: 'Pick a food word.' },
    { level: 3, q_zh: '', q_en: 'Tom has a red car. He drives it on the rug.\nWhat color is Tom\'s car?', answer: 'red', check: { kind: 'none' }, choices: [], hint_zh: '', hint_en: 'Check the first sentence.' },
    { level: 4, q_zh: '', q_en: 'Write the missing letter: d __ mplings', answer: 'u', check: { kind: 'none' }, choices: [], hint_zh: '', hint_en: 'Say the word aloud.' },
  ];
  it('R94: strips q_zh on English items and retries when Chinese appears inside q_en or choices', async () => {
    const withChinese = diverseEn.map((it, k) => (k === 0 ? { ...it, q_en: 'Fill in: I eat ___ (面包).', q_zh: '填空' } : it));
    const { d } = deps('');
    d.provider = fakeProvider([JSON.stringify({ items: withChinese }), JSON.stringify({ items: diverseEn })]);
    const set = await makePractice(d, { subject: 'english', skill: 'Food', count: 4 });
    expect((d.provider as ReturnType<typeof fakeProvider>).calls).toHaveLength(2);
    expect(set.items.every((it) => it.q_zh === '' && !/[\u4e00-\u9fff]/.test(it.q_en))).toBe(true);
  });
  it('R94: retries when all questions provide options despite a without-options requirement', { meta: { guards: ['R94.5'] } }, async () => {
    const req = '1. no more Chinese 2. Diversify: filling blanks with or without options, dialogue, reading, spelling';
    const allWithChoices = diverseEn.map((it) => ({ ...it, choices: [it.answer, 'apple', 'book'] }));
    const { d } = deps('');
    d.provider = fakeProvider([JSON.stringify({ items: allWithChoices }), JSON.stringify({ items: diverseEn })]);
    const set = await makePractice(d, { subject: 'english', skill: 'Food', count: 4, requirements: req });
    expect((d.provider as ReturnType<typeof fakeProvider>).calls).toHaveLength(2);
    expect(set.items.some((it) => it.choices.length === 0)).toBe(true);
  });
});
