import { describe, it, expect } from 'vitest';
import { ATTEMPT_KEYS, attemptFields, historyParams, summaryParams } from './attempts';

describe('学习情况 filters (D34, Q4)', () => {
  it('the list shows mistakes unless "全部" is picked', () => {
    expect(historyParams({})).toEqual({ result: 'wrong' });
    expect(historyParams({ result: 'all', page: '2' })).toEqual({ page: '2' });
    expect(historyParams({ result: 'right', subject: 'chinese' })).toEqual({ result: 'right', subject: 'chinese' });
  });
  it('only the day range and subject drive the KPIs and skill table', () => {
    expect(summaryParams({ from: '2026-12-01', subject: 'math', result: 'all', skill: 's', page: '3' })).toEqual({ from: '2026-12-01', subject: 'math' });
  });
  it('fields: day range, subject (with 语文), source, result, skill', () => {
    const f = attemptFields(['声调']);
    expect(f.map((x) => x.key)).toEqual([...ATTEMPT_KEYS]);
    const subject = f.find((x) => x.key === 'subject');
    expect(subject?.type === 'select' && subject.options.map(([v]) => v)).toEqual(['math', 'chinese', 'english']);
    const result = f.find((x) => x.key === 'result');
    expect(result?.type === 'select' && result.all).toBe('只看错题');
  });
  it('a chosen skill stays in the options when the subject filter no longer lists it (review)', () => {
    const skill = attemptFields(['声调'], '移多补少').find((x) => x.key === 'skill');
    expect(skill?.type === 'select' && skill.options.map(([v]) => v)).toEqual(['声调', '移多补少']);
  });
});
