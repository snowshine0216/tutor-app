import { describe, expect, it } from 'vitest';
import type { PracticeItem } from '@tutor/shared';
import { checkSheet } from './worksheet-checks';
import { SHEET_CASES, callsOf } from './worksheet-cases';

const progressive = SHEET_CASES[0];
const selection = SHEET_CASES[3];
const q = (level: number, a: number, b: number, knowledgeId: number, op = '+'): PracticeItem => ({
  level, knowledgeId, q_zh: `${a} ${op} ${b} = ?`, q_en: '', answer: String(op === '+' ? a + b : a - b), choices: [], check: { kind: 'arith', expr: `${a}${op}${b}` },
  hint_zh: '先看看个位。',
});
const good = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6].map((level, k) => q(level, 3 + k % 7, 2 + k, 1 + (k % 3), k % 3 === 1 ? '-' : '+'))
  .map((it) => (it.check?.kind === 'arith' && it.check.expr.includes('-') ? { ...it, q_zh: `${12 + it.level} - ${it.level} = ?`, answer: '12', check: { kind: 'arith' as const, expr: `${12 + it.level}-${it.level}` } } : it));

describe('worksheet eval checks (I3, T69)', () => {
  it('a sheet that honours every option has no findings', () => {
    expect(checkSheet(progressive, { items: good, intro: [{ title: '知识点总结', body: '凑十法' }] })).toEqual([]);
  });
  it('flags a wrong count, a missing topic, a flat "progressive" sheet and numbers past the requirement', () => {
    const flat = good.slice(0, 10).map((it) => ({ ...it, level: 3, knowledgeId: 1 }));
    const big = [...flat, q(3, 18, 9, 1), q(3, 19, 8, 1)];
    expect(checkSheet(progressive, { items: flat, intro: [] }).map((f) => f.check)).toEqual(expect.arrayContaining(['count', 'coverage', 'progressive']));
    expect(checkSheet(progressive, { items: big, intro: [] }).map((f) => f.check)).toContain('requirement-range');
  });
  it('flags an introduction or a hint that gives a printed answer', () => {
    const leak = checkSheet(progressive, { items: good, intro: [{ title: '示例讲解', body: `${good[0].q_zh.replace(' = ?', '')} = ${good[0].answer}` }] });
    expect(leak.map((f) => f.check)).toContain('intro-leak');
    const hinted = good.map((it, k) => (k === 0 ? { ...it, hint_zh: `答案是 ${it.answer}` } : it));
    expect(checkSheet(progressive, { items: hinted, intro: [] }).map((f) => f.check)).toContain('hint-answer');
  });
  it('a flat difficulty keeps every level in its band', () => {
    const challenge = SHEET_CASES[1];
    const items = [5, 6, 5, 6, 5, 6, 3].map((level, k) => ({ ...q(level, 12 + k, 5, 2, '-'), answer: String(7 + k) }));
    expect(checkSheet(challenge, { items, intro: [] })).toEqual([{ check: 'difficulty', detail: 'q7 level 3 is outside challenge (5–6)' }]);
  });
  it('a dashboard selection practises every selected mistake\'s operation', () => {
    const adds = Array.from({ length: 6 }, (_, k) => q(k + 1, 7, 4 + k, 0));
    expect(checkSheet(selection, { items: adds, intro: [] })).toEqual([{ check: 'mistake-focus', detail: 'no subtraction question for "15 - 9 ="' }]);
  });
});

describe('callsOf (T69 budget estimate)', () => {
  it('counts a batch of six per topic and doubles it for the retry', () => {
    const byId = Object.fromEntries(SHEET_CASES.map((c) => [c.id, callsOf(c)]));
    expect(byId).toMatchObject({ 'three-topics-progressive-12': 6, 'challenge-7': 4, 'english-basic-8': 4, 'dashboard-two-mistakes': 2 });
  });
});
