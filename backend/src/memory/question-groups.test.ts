// T127: 答题记录 compares questions only inside small groups. The result must equal comparing every row with every newer one.
import { expect, it } from 'vitest';
import type { Attempt } from './attempts';
import { sameItem, sameQuestion } from './question';
import { latestHomework } from './summary';

const row = (p: Partial<Attempt>): Attempt => ({
  id: 'x', ts: 0, day: '2026-12-10', source: 'homework', subject: 'math', skill: 's', question: '8 + 5 =', student: '12', correct: '13', right: false, err: '', ...p,
});
const fig = (key: string, missing = false) => ({ key, available: !missing, missing });
const ids = (list: readonly Attempt[]) => latestHomework(list).map((a) => a.id);

const subjectOf = (a: Attempt) => a.originalSubject ?? a.subject;
const item = (a: Attempt) => ({ text: a.originalQuestion ?? a.question, figure: a.figure });
const everyPair = (newestFirst: readonly Attempt[]) => newestFirst.reduce<Attempt[]>((kept, a) =>
  (kept.some((k) => subjectOf(k) === subjectOf(a) && sameItem(item(k), item(a))) ? kept : [...kept, a]), []);

it('LINK: a row whose subject the parent changed is still the same question as before', { meta: { guards: ['R321.8'] } }, () => {
  expect(ids([row({ id: 'new', ts: 2 }), row({ id: 'old', ts: 1, subject: 'chinese', originalSubject: 'math' })])).toEqual(['new']);
  expect(ids([row({ id: 'new', ts: 2, subject: 'chinese', originalSubject: 'math' }), row({ id: 'old', ts: 1, subject: 'chinese' })])).toEqual(['new', 'old']);
});

it('LINK: the same visual question without its figure is still one question', { meta: { guards: ['R321.9'] } }, () => {
  expect(ids([row({ id: 'new', ts: 2, figure: fig('lesson|1||', true) }), row({ id: 'old', ts: 1, figure: fig('lesson|1||aaaa') })])).toEqual(['new']);
  expect(ids([row({ id: 'new', ts: 2, figure: fig('lesson|1||bbbb') }), row({ id: 'old', ts: 1, figure: fig('lesson|1||aaaa') })])).toEqual(['new', 'old']);
});

it('LINK: grouping rows shows exactly the rows that comparing every pair shows', { meta: { guards: ['R321.10'] } }, () => {
  const texts = ['8+5=', '（1）8 + 5 = ?', '18+5=', '1.5+2=', '15+2=', '小明有8支铅笔，又买了5支，一共有几支？', '小明有8支铅笔，又买了5支，一共有多少支？', '大的反义词', '大的反义词是', '给“大”注音', ''];
  const figures = [undefined, undefined, fig('l|1||aaaa'), fig('l|1||', true), fig('l|2||aaaa')];
  const rows = Array.from({ length: 600 }, (_, i) => row({
    id: `r${i}`, ts: 600 - i, question: texts[(i * 7 + Math.floor(i / 11)) % texts.length], figure: figures[(i * 3 + Math.floor(i / 5)) % figures.length],
    subject: i % 4 ? 'math' : 'chinese', originalSubject: i % 6 ? undefined : 'english',
  }));
  const samples = Array.from({ length: 60 }, (_, k) => rows.slice(k * 10, k * 10 + 10 + (k % 9) * 10));
  expect(samples.map(ids)).toEqual(samples.map((list) => everyPair(list).map((a) => a.id)));
});

// Fixed answers, taken from the rule before it was made faster.
const SAME: ReadonlyArray<readonly [string, string]> = [
  ['哈哈哈哈哈哈', '哈哈哈哈哈'], ['滴答滴答滴答滴答', '滴答滴答滴答'], ['一二三四五六七八九十', '一二三四五六七'], ['树', '树'], ['', ''],
];
const DIFFERENT: ReadonlyArray<readonly [string, string]> = [
  ['哈哈哈哈花', '哈哈花花花'], ['滴答滴答滴答滴答', '滴答滴答'], ['一二三四五六七八九十', '一二三四五六'], ['大的反义词', '大的近义词'], ['有8支笔', '有9支笔'], ['树', '花'],
];

it('LINK: the same question is found by 80 % equal character pairs, counting repeated ones', { meta: { guards: ['R321.12'] } }, () => {
  expect(SAME.filter(([a, b]) => !sameQuestion(a, b) || !sameQuestion(b, a))).toEqual([]);
  expect(DIFFERENT.filter(([a, b]) => sameQuestion(a, b) || sameQuestion(b, a))).toEqual([]);
});
