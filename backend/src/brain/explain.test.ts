import { describe, it, expect } from 'vitest';
import { alignExplanations, explainItems } from './explain';
import { explainPrompt } from './prompts';
import { fakeProvider } from './fake';
import type { UsageRow } from '../usage/ledger';
import type { BrainDeps } from './call';

const deps = (reply: string) => {
  const rows: UsageRow[] = [];
  const provider = fakeProvider([reply]);
  const d: BrainDeps = { provider, effort: 'low', record: (r) => { rows.push(r); }, now: () => new Date('2026-12-12T02:00:00Z') };
  return { d, rows, provider };
};
const wrong = { question: '8 + 5 =', student: '12', correct: '13' };

describe('explainPrompt (D27: the D19 rules, text only)', () => {
  it('lists the items with what she wrote and the right answer, and keeps the 7-year-old rules', () => {
    const p = explainPrompt('math', [wrong, { question: '9 ○ 6+4', student: '', correct: '<' }]);
    expect(p).toContain('"question":"8 + 5 ="');
    expect(p).toContain('"student":"12"');
    expect(p).toMatch(/one small step per sentence/);
    expect(p).toContain('小明比小红多 6 颗');
  });
  it('asks for English explanations only for English items', () => {
    expect(explainPrompt('math', [wrong])).not.toContain('explain_en');
    expect(explainPrompt('english', [{ question: 'c_t', student: 'k', correct: 'a' }])).toContain('explain_en');
  });
});

describe('explainItems', () => {
  it('returns one explanation per input item in input order and logs purpose=explain with the worksheet ref', async () => {
    const reply = JSON.stringify({ items: [{ i: 1, explain_zh: '二', hint_zh: 'h2' }, { i: 0, explain_zh: '一', hint_zh: 'h1' }] });
    const { d, rows, provider } = deps(reply);
    const r = await explainItems(d, { subject: 'math', worksheetId: 'w1', items: [wrong, { question: 'q2', student: '', correct: '3' }] });
    expect(r).toEqual([{ explain_zh: '一', hint_zh: 'h1' }, { explain_zh: '二', hint_zh: 'h2' }]);
    expect(rows.map((x) => [x.purpose, x.ref])).toEqual([['explain', 'w1']]);
    expect(provider.calls[0].images ?? []).toHaveLength(0); // text only: no photo
  });
  it('an item the model left out gets an empty explanation (the page falls back to the hint button)', async () => {
    const { d } = deps(JSON.stringify({ items: [{ i: 0, explain_zh: '一' }] }));
    const r = await explainItems(d, { subject: 'math', worksheetId: 'w', items: [wrong, wrong] });
    expect(r[1]).toEqual({});
  });
  it('falls back to list position when the model drops "i"', async () => {
    const { d } = deps(JSON.stringify({ items: [{ explain_zh: '一' }, { explain_zh: '二' }] }));
    const r = await explainItems(d, { subject: 'math', worksheetId: 'w', items: [wrong, wrong] });
    expect(r.map((x) => x.explain_zh)).toEqual(['一', '二']);
  });
  it('a reply numbered from 1 instead of 0 still lands on the right items (review)', { meta: { guards: ['R10.1'] } }, () => {
    expect(alignExplanations([{ i: 1, explain_zh: '一' }, { i: 2, explain_zh: '二' }], 2).map((x) => x.explain_zh)).toEqual(['一', '二']);
    expect(alignExplanations([{ i: 0, explain_zh: '一' }, { i: 1, explain_zh: '二' }], 2).map((x) => x.explain_zh)).toEqual(['一', '二']);
  });
  it('drops a hint that gives the answer, keeps the explanation and the hints that only point the way (T148)', { meta: { guards: ['R374.21'] } }, async () => {
    const { d } = deps(JSON.stringify({ items: [
      { i: 0, explain_zh: '8 加 2 是 10，再加 3 是 13。', hint_zh: '答案是 13。' },
      { i: 1, explain_zh: '一', hint_zh: '8 还差几个到 10？' },
      { i: 2, explain_zh: '中间是 a。', explain_en: 'It is cat.', hint_zh: '中间听到什么音？', hint_en: 'The word is cat.' },
    ] }));
    const r = await explainItems(d, { subject: 'math', worksheetId: 'w', items: [wrong, wrong, { question: 'c_t', student: 'cut', correct: 'cat' }] });
    expect(r).toEqual([
      { explain_zh: '8 加 2 是 10，再加 3 是 13。' },
      { explain_zh: '一', hint_zh: '8 还差几个到 10？' },
      { explain_zh: '中间是 a。', explain_en: 'It is cat.', hint_zh: '中间听到什么音？' },
    ]);
  });
  it('an English choice named in a hint never reaches her, and a good English hint does (T148)', { meta: { guards: ['R374.30'] } }, async () => {
    const { d } = deps(JSON.stringify({ items: [
      { i: 0, explain_en: 'We say an before a vowel sound.', hint_en: 'Use an.' },
      { i: 1, explain_en: 'She is one girl.', hint_en: 'Is She one person or more than one?' },
    ] }));
    const items = [{ question: 'This is ___ orange. (a / an)', student: 'a', correct: 'an' }, { question: 'She ___ happy.', student: 'are', correct: 'is' }];
    expect(await explainItems(d, { subject: 'english', worksheetId: 'w', items })).toEqual([
      { explain_en: 'We say an before a vowel sound.' },
      { explain_en: 'She is one girl.', hint_en: 'Is She one person or more than one?' },
    ]);
  });
});
