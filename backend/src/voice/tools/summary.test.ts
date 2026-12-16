import { describe, it, expect } from 'vitest';
import { summaryForVoice } from './summary';
import type { LearnerSummary } from '../../memory/summary';

const sum = (over: Partial<LearnerSummary> = {}): LearnerSummary => ({
  total: 10, accuracy: 0.7, days14: 3, weakest: '移多补少',
  historySkills: [], bySkill: [], errors: [],
  recentMistakes: Array.from({ length: 6 }, (_, i) => ({ question: `q${i}`, student: `s${i}`, correct: `c${i}`, skill: '移多补少', subject: 'math' as const, day: '2026-12-10' })),
  reviewFirst: [{ skill: '移多补少', subject: 'math', n: 4, ok: 1, p: 0.25 }],
  ...over,
});

describe('learner summary for the voice tutor', () => {
  it('weak skills as percentages, the 5 newest mistakes with her answer and the right one', () => {
    const v = summaryForVoice(sum());
    expect(v).toMatchObject({ total: 10, accuracy_percent: 70, review_first: [{ skill: '移多补少', accuracy_percent: 25, questions: 4 }] });
    expect(v.recent_mistakes).toHaveLength(5);
    expect(v.recent_mistakes[0]).toEqual({ question: 'q0', her_answer: 's0', correct_answer: 'c0', skill: '移多补少' });
  });
  it('says so when there is nothing yet', () => {
    expect(summaryForVoice(sum({ total: 0, accuracy: null, recentMistakes: [], reviewFirst: [] })))
      .toMatchObject({ total: 0, accuracy_percent: null, next: expect.stringContaining('还没有') });
  });
});
