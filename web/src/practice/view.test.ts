import { describe, it, expect } from 'vitest';
import type { PracticeItem } from '@tutor/shared';
import { start, judge, next, qText, qSub, hintOf, praise, firstTryScore, isDone, practiceAttempt, shouldSavePractice } from './view';

const item = (p: Partial<PracticeItem> = {}): PracticeItem => ({
  level: 1, q_zh: '8 + 5 = ?', q_en: '8 + 5 = ?', answer: '13', check: { kind: 'arith', expr: '8+5' }, choices: [], hint_zh: '凑十', hint_en: 'make ten', ...p,
});
const set = [item(), item({ level: 2 })];

describe('practice flow', () => {
  it('right on the first try counts as right', () => {
    const r = judge(start(), set, '13');
    expect(r.outcome).toBe('right');
    expect(r.state).toMatchObject({ i: 0, tries: 0, res: [true], answered: true });
  });
  it('first miss → hint, second miss → reveal; a later right answer still counts as wrong', () => {
    const a = judge(start(), set, '12');
    expect(a.outcome).toBe('hint');
    expect(a.state).toMatchObject({ tries: 1, res: [false], answered: false });
    expect(judge(a.state, set, '13')).toMatchObject({ outcome: 'right', state: { res: [false], answered: true } });
    expect(judge(a.state, set, '11')).toMatchObject({ outcome: 'reveal', state: { res: [false], answered: true } });
  });
  it('blank answers are ignored', () => expect(judge(start(), set, '  ').outcome).toBe('blank'));
  it('uses the calculator for arithmetic (十三 counts)', () => expect(judge(start(), set, '十三').outcome).toBe('right'));
  it('next moves on and resets tries; isDone after the last', () => {
    const s = next(judge(start(), set, '13').state);
    expect(s).toMatchObject({ i: 1, tries: 0, answered: false });
    expect(isDone(next(judge(s, set, '13').state), set)).toBe(true);
    expect(firstTryScore(next(judge(s, set, '13').state))).toBe(2);
  });
  it('does not mutate state', () => {
    const s0 = start();
    judge(s0, set, '12');
    expect(s0).toEqual(start());
  });
});

describe('question text', () => {
  it('R94: math shows Chinese; English shows English with NO Chinese subtitle or Chinese hint fallback', () => {
    expect(qText(item({ q_zh: '中', q_en: 'en' }), 'math', 'zh')).toBe('中');
    expect(qText(item({ q_zh: '中', q_en: 'en' }), 'english', 'zh')).toBe('en');
    expect(qSub(item({ q_zh: '中', q_en: 'en' }), 'english', 'zh')).toBe('');
    expect(qSub(item({ q_zh: '中', q_en: 'en' }), 'math', 'zh')).toBe('');
  });
  it('hints follow the lesson language and English never falls back to Chinese', () => {
    expect(hintOf(item(), 'math', 'zh')).toBe('凑十');
    expect(hintOf(item(), 'english', 'zh')).toBe('make ten');
    expect(hintOf(item({ hint_en: '' }), 'english', 'zh')).toBe('');
  });
  it('praise picks from the list deterministically given a number', () => {
    expect(praise('zh', 0)).toBe('太棒了！');
    expect(praise('en', 0.99)).toBe('Super thinking!');
  });
});

describe('practiceAttempt', () => {
  it('records the first-try result, the level and careless on a miss', () => {
    const s = judge(start(), set, '12').state;
    expect(practiceAttempt({ subject: 'math', skill: '进位加法' }, set[0], '13', s, 'zh')).toEqual({
      source: 'practice', subject: 'math', skill: '进位加法', question: '8 + 5 = ?', student: '13', correct: '13', right: false, err: 'careless', level: 1,
    });
    const ok = judge(start(), set, '13').state;
    expect(practiceAttempt({ subject: 'math', skill: 'x' }, set[0], '13', ok, 'zh')).toMatchObject({ right: true, err: '' });
  });
  it('saves immediately on a 1st-try miss (before try 2) and never duplicates on try 2 or saves help/blank', { meta: { guards: ['R93.3'] } }, () => {
    const s0 = start();
    expect(shouldSavePractice(s0, judge(s0, set, '').state)).toBe(false);
    expect(shouldSavePractice(s0, judge(s0, set, '这题怎么做？').state)).toBe(false);
    expect(shouldSavePractice(s0, judge(s0, set, '13').state)).toBe(true);
    const miss1 = judge(s0, set, '12').state;
    expect(shouldSavePractice(s0, miss1)).toBe(true);
    expect(shouldSavePractice(miss1, judge(miss1, set, '13').state)).toBe(false);
    expect(shouldSavePractice(miss1, judge(miss1, set, '11').state)).toBe(false);
  });
});

it('asking for help never consumes a typed practice try or changes first-try accuracy', () => {
  const initial = start();
  const help = judge(initial, set, '这题怎么做？');
  expect(help.state).toEqual(initial);
  expect(help.outcome).toBe('help');
  expect(judge(help.state, set, '13').state.res).toEqual([true]);
  const questionAnswer = item({ answer: 'How are you?', check: { kind: 'none' } });
  expect(judge(initial, [questionAnswer], 'How are you?').outcome).toBe('right');
});
it('does not score an explanation request that mentions the numerical answer', () => {
  expect(judge(start(), set, '为什么是13？').outcome).toBe('help');
});
