import { describe, it, expect } from 'vitest';
import { summarize } from './summary';
import type { Attempt } from './attempts';

const a = (p: Partial<Attempt>): Attempt => ({
  id: Math.random().toString(36), ts: 0, day: '2026-12-10', source: 'homework', subject: 'math', skill: '进位加法',
  question: '8 + 5 =', student: '12', correct: '13', right: false, err: 'careless', ...p,
});
const today = new Date(2026, 11, 10, 15);

describe('summarize (learner summary, ported from the prototype dashboard)', () => {
  const seed = [
    a({ ts: 5, right: true, err: '' }), a({ ts: 4 }), a({ ts: 3, right: true, err: '' }), a({ ts: 2, right: true, err: '' }),
    a({ ts: 6, skill: '比大小（>、<、=）', question: '9 ○ 6+4', student: '>', correct: '<', err: 'concept', day: '2026-12-09' }),
    a({ ts: 7, skill: '比大小（>、<、=）', right: true, err: '', day: '2026-11-01' }),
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
    expect(summarize([...seed, a({ ts: 9, err: 'concept' })], today).errors).toEqual([{ err: 'concept', count: 2 }, { err: 'careless', count: 1 }]);
  });
  it('recent mistakes newest first (max 6) and review-first = up to 3 skills below 90%', () => {
    const s = summarize(seed, today);
    expect(s.recentMistakes.map((m) => m.question)).toEqual(['9 ○ 6+4', '8 + 5 =']);
    expect(s.reviewFirst.map((r) => r.skill)).toEqual(['比大小（>、<、=）', '进位加法']);
  });
  it('empty history gives an empty summary', () => {
    expect(summarize([], today)).toMatchObject({ total: 0, accuracy: null, days14: 0, weakest: null, bySkill: [], errors: [], recentMistakes: [] });
  });
});
