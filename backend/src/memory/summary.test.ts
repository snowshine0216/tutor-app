import { describe, it, expect } from 'vitest';
import { questionKey, sameQuestion, summarize } from './summary';
import type { Attempt } from './attempts';

const a = (p: Partial<Attempt>): Attempt => ({
  id: Math.random().toString(36), ts: 0, day: '2026-12-10', source: 'homework', subject: 'math', skill: '进位加法',
  question: '8 + 5 =', student: '12', correct: '13', right: false, err: 'careless', ...p,
});
const today = new Date(2026, 11, 10, 15);

describe('summarize (learner summary, ported from the prototype dashboard)', () => {
  const seed = [
    a({ ts: 5, right: true, err: '', question: '9 + 4 =' }), a({ ts: 4 }), a({ ts: 3, right: true, err: '', question: '7 + 6 =' }), a({ ts: 2, right: true, err: '', question: '8 + 8 =' }),
    a({ ts: 6, skill: '比大小（>、<、=）', question: '9 ○ 6+4', student: '>', correct: '<', err: 'concept', day: '2026-12-09' }),
    a({ ts: 7, skill: '比大小（>、<、=）', question: '5 ○ 3', right: true, err: '', day: '2026-11-01' }),
    a({ ts: 8, skill: '颜色 Colours', subject: 'english', right: true, err: '', source: 'practice', day: '2026-12-01' }),
  ];
  it('KPIs: total, accuracy, study days in the last 14 days, weakest skill', () => {
    const s = summarize(seed, today);
    expect(s.total).toBe(7);
    expect(s.accuracy).toBeCloseTo(5 / 7, 10);
    expect(s.days14).toBe(3); // 12-10, 12-09, 12-01 (11-01 is too old)
    expect(s.weakest).toBe('比大小（>、<、=）');
  });
  it('accuracy by skill, weakest first', () => {
    expect(summarize(seed, today).bySkill.map((x) => [x.skill, x.n, x.ok])).toEqual([
      ['比大小（>、<、=）', 2, 1], ['进位加法', 4, 3], ['颜色 Colours', 1, 1],
    ]);
  });
  it('error types counted on wrong answers, most common first', () => {
    expect(summarize([...seed, a({ ts: 9, err: 'concept', question: '6 + 7 =' })], today).errors).toEqual([{ err: 'concept', count: 2 }, { err: 'careless', count: 1 }]);
  });
  it('recent mistakes newest first (max 6) and review-first = up to 3 skills below 90%', () => {
    const s = summarize(seed, today);
    expect(s.recentMistakes.map((m) => m.question)).toEqual(['9 ○ 6+4', '8 + 5 =']);
    expect(s.reviewFirst.map((r) => r.skill)).toEqual(['比大小（>、<、=）', '进位加法']);
  });
  it('a homework question checked again counts once: the latest check wins (spaces and punctuation ignored)', () => {
    const list = [
      a({ ts: 1, skill: '移多补少', question: 'Benny 给 Casey ____ 支飞镖。', student: '', err: 'blank' }),
      a({ ts: 2, skill: '移多补少', question: 'Benny给Casey ____ 支飞镖', student: '', err: 'blank' }),
      a({ ts: 3, skill: '移多补少', question: 'Benny 有 19 支飞镖', student: '19-7=12', right: true, err: '' }),
      a({ ts: 4, skill: '移多补少', question: 'Benny有19支飞镖。', student: '19-7=12', right: true, err: '' }),
    ];
    const s = summarize(list, today);
    expect(s.total).toBe(2);
    expect(s.bySkill).toEqual([expect.objectContaining({ skill: '移多补少', n: 2, ok: 1 })]);
    expect(s.recentMistakes.map((m) => m.question)).toEqual(['Benny给Casey ____ 支飞镖']);
  });
  it('questionKey ignores spacing, punctuation and bracketed word notes, not maths brackets', () => {
    expect(questionKey('Benny 给 Casey 多少支飞镖？（先求 Casey 有几支）')).toBe(questionKey('Benny给Casey多少支飞镖？（先列式求Casey的支数）'));
    expect(questionKey('（ ）+ 3 = 10')).toBe(questionKey('( )+3=10'));
    expect(questionKey('(3+4)×2')).not.toBe(questionKey('(5+2)×2'));
  });
  it('sameQuestion: reworded by the model is the same; other numbers are a different question', () => {
    const a1 = 'Benny有19支飞镖，Casey比Benny少7支飞镖。Benny给Casey多少支飞镖，才能使Benny比Casey多1支飞镖？';
    const a2 = 'Benny 有 19 支飞镖，Casey 比 Benny 少 7 支飞镖。Benny 给 Casey 几支飞镖，才能使 Benny 比 Casey 多 1 支飞镖？（先算 Casey 有几支）';
    expect(sameQuestion(a1, a2)).toBe(true);
    expect(sameQuestion('8 + 5 =', '8+5=')).toBe(true);
    expect(sameQuestion('小猫有 9 条鱼，又钓了 4 条，一共有几条？', '小猫有 9 条鱼，又钓了 5 条，一共有几条？')).toBe(false);
    expect(sameQuestion('13 - 5 =', '13 - 6 =')).toBe(false);
    expect(sameQuestion('小猫有 9 条鱼，又钓了 4 条，一共有几条？', '小狗有 9 根骨头，吃了 4 根，还剩几根？')).toBe(false);
  });
  it('a reworded re-check from an older sheet still counts once (latest wins)', () => {
    const list = [
      a({ ts: 1, worksheetId: 'old-uuid', question: 'Benny有19支飞镖，Casey比Benny少7支飞镖。Benny给Casey多少支飞镖，才能使Benny比Casey多1支飞镖？', student: '答：空着', err: 'blank' }),
      a({ ts: 2, worksheetId: 'photo-hash', question: 'Benny 有 19 支飞镖，Casey 比 Benny 少 7 支飞镖。Benny 给 Casey 几支飞镖，才能使 Benny 比 Casey 多 1 支飞镖？（先算 Casey 有几支）', student: '答：空着', err: 'blank' }),
    ];
    const s = summarize(list, today);
    expect(s.total).toBe(1);
    expect(s.recentMistakes).toHaveLength(1);
    expect(s.errors).toEqual([{ err: 'blank', count: 1 }]);
  });
  it('the same sheet checked twice counts only its latest check, even if the model worded a question differently', () => {
    const list = [
      a({ ts: 1, worksheetId: 'sheet1', question: 'Benny 给 Casey 几支飞镖，才能使 Benny 比 Casey 多 1 支？', student: '' , err: 'blank' }),
      a({ ts: 2, worksheetId: 'sheet1', question: 'Benny给Casey ____ 支飞镖。', student: '', err: 'blank' }),
      a({ ts: 2, worksheetId: 'sheet1', question: 'Benny 有 19 支飞镖', student: '19-7=12', right: true, err: '' }),
      a({ ts: 3, worksheetId: 'sheet2', question: '9 + 4 =' }),
    ];
    const s = summarize(list, today);
    expect(s.total).toBe(3);
    expect(s.recentMistakes.map((m) => m.question)).toEqual(['9 + 4 =', 'Benny给Casey ____ 支飞镖。']);
  });
  it('the same practice question done in two sets counts twice, but shows once in recent mistakes', () => {
    const list = [a({ ts: 1, source: 'practice', question: '3 + 9 = □' }), a({ ts: 2, source: 'practice', question: '3 + 9 = □' })];
    const s = summarize(list, today);
    expect(s.total).toBe(2);
    expect(s.recentMistakes).toHaveLength(1);
  });
  it('empty history gives an empty summary', () => {
    expect(summarize([], today)).toMatchObject({ total: 0, accuracy: null, days14: 0, weakest: null, bySkill: [], errors: [], recentMistakes: [] });
  });
});
