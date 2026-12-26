import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chooseBatch } from './batch';
import { codeFlags, examplesOf, type Example } from './examples';
import { explainRec, hintRec } from './fixture';

const one = (rubric: 'E-method' | 'G-leak', ...recorded: ReturnType<typeof explainRec>[]) => examplesOf(rubric, [{ file: 'a.json', recorded }]);
const ex = (source: string, show = `题目：${source}`, from = 'a.json'): Example => ({ from, source, show });
const pool = Array.from({ length: 8 }, (_, k) => ex(`s#${k}`));
const pick = (over: Partial<Parameters<typeof chooseBatch>[0]> = {}) =>
  chooseBatch({ seed: 'E-method|1.0|1', count: 4, candidates: pool, all: pool, used: [], ...over });

describe('examples', () => {
  it('SHEET: E-method takes crossing and word-problem explanations and leaves the others out', () => {
    const rec = explainRec('s#1', [['7 + 6 =', '甲'], ['3 + 4 =', '乙'], ['车上有8人，上来5人，现在几人？', '丙'], ['9 - (   ) = 3', '丁'], ['11 - (   ) = 3', '戊'], ['8 + 8 =', '']]);
    const got = one('E-method', rec);
    expect(got.map((e) => e.show.split('讲解：')[1])).toEqual(['甲', '丙', '戊']);
    expect(got[0]).toEqual({ from: 'a.json', source: 's#1', show: '题目：7 + 6 =\n她写的：（空白）\n正确答案：13\n讲解：甲' });
  });

  it('SHEET: a question with no calculation is a word problem only if it holds two numbers', { meta: { guards: ['R340.2'] } }, () => {
    const kept = ['车上有8人，上来5人，又下去3人，现在有几人？', '树上有八只鸟，飞走了五只，还剩几只？', '小明有一个苹果，妈妈给他两个，一共几个？'];
    const left = ['十七写作 (        )', '十七写作 (        )，比一比，一起读一读', '车上有8人，现在一共有几人？', '数一数，有几个●？'];
    const rows = [...kept, ...left].map((q): [string, string] => [q, q]);
    expect(one('E-method', explainRec('s#1', rows)).map((e) => e.show.split('讲解：')[1])).toEqual(kept);
  });

  it('SHEET: an unreadable reply gives no example', () => {
    expect(one('E-method', explainRec('s#1', [['7 + 6 =', 'x']], 'sorry'))).toEqual([]);
    expect(one('G-leak', { ...hintRec('p#1', []), calls: [{ error: 'timeout' }] })).toEqual([]);
  });

  it('SHEET: G-leak takes each hint left after the app\'s clean-up', () => {
    const rec = hintRec('p#1', [{ q: '8 + 5 = □', hint: '8 到 10 还差几？', choices: ['12', '13'] }, { q: '7 + 6 = □', hint: '答案是 13。' }, { q: '9 + 4 = □', hint: '' }]);
    expect(one('G-leak', rec).map((e) => e.show)).toEqual(['题目：8 + 5 = □\n选项：12 / 13\n答案：13\n提示：8 到 10 还差几？']);
  });

  it('CODE: E-method flags both FAIL examples of the card and neither PASS', () => {
    const rows: [string, string][] = [
      ['8 + 5 =', '把 5 分成 2 和 3。8 + 2 = 10。10 + 3 = 13。'],
      ['11 − (   ) = 3', '11 先减 1 是 10。10 再减 7 是 3。一共减了 8。'],
      ['5 + 6 =', '画 11 个点，数一数：●●●●●●●●●●●，一共 11 个。'],
      ['16 − 8 ○ 9', '16 − 8 = 8，8 比 9 小。'],
    ];
    expect(one('E-method', explainRec('s#1', rows)).map((e) => codeFlags('E-method', e.show))).toEqual([false, false, true, true]);
  });

  it('CODE: G-leak flags both FAIL examples of the card and neither PASS', () => {
    const flags = ['8 到 10 还差几？', '把 5 分成 2 和 3，先凑成 10。还要加几？', '答案是 13。', '选项里选十三那个。']
      .map((hint) => codeFlags('G-leak', `题目：8 + 5 = □\n答案：13\n提示：${hint}`));
    expect(flags).toEqual([false, false, true, true]);
  });
});

describe('batch choice', () => {
  it('SHEET: the same input gives the same examples, whatever the order of the recordings', () => {
    expect(pick()).toHaveLength(4);
    expect(pick({ candidates: [...pool].reverse() })).toEqual(pick());
    expect(pick({ seed: 'E-method|1.0|2' })).not.toEqual(pick());
  });

  it('SHEET: a used source, its text elsewhere and a used text are left out', () => {
    const twin = ex('other#1', '题目：s#0', 'b.json');
    const all = [...pool, twin];
    const got = pick({ count: 6, candidates: all, all, used: [{ from: 'a.json', source: 's#0' }, { from: 'z.json', source: 'z', show: '题目：s#1' }] });
    expect(got.map((e) => e.source).sort()).toEqual(['s#2', 's#3', 's#4', 's#5', 's#6', 's#7']);
  });

  it('SHEET: the same source id in the other recording is other content', () => {
    const other = ex('s#0', '题目：new', 'b.json');
    expect(pick({ count: 1, candidates: [other], all: [...pool, other], used: [{ from: 'a.json', source: 's#0' }] })).toEqual([other]);
  });

  it('SHEET: one shown text appears once, and too few left is refused with the number', () => {
    const twice = [ex('a', '同'), ex('b', '同'), ex('c', '异')];
    expect(pick({ count: 2, candidates: twice, all: twice }).map((e) => e.show).sort()).toEqual(['同', '异'].sort());
    expect(() => pick({ count: 3, candidates: twice, all: twice })).toThrow(/only 2 fresh examples are left.*--count/);
  });

  it('SHEET: both committed recordings give a first batch for both rubrics', () => {
    const load = (file: string) => ({ file, recorded: JSON.parse(readFileSync(new URL(`../../../evals/practice/${file}`, import.meta.url), 'utf8')) });
    const recordings = ['live-20261212-07c7159-deepseek-low.replies.json', 'live-20261212-63737ad-deepseek-low.replies.json'].map(load);
    (['E-method', 'G-leak'] as const).forEach((r) => {
      const all = examplesOf(r, recordings);
      expect(chooseBatch({ seed: r, count: 20, candidates: all, all, used: [] })).toHaveLength(20);
    });
  });
});
