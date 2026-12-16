import { describe, expect, it } from 'vitest';
import type { AttemptRow } from '../api';
import { practiceForSelection, toggleMistake } from './selection';

const attempt = (id: string, patch: Partial<AttemptRow> = {}): AttemptRow => ({ id, ts: 1, day: '2026-12-12', source: 'homework', subject: 'math', skill: '移多补少', question: `小明有${id}个，小红有2个，给几个两人一样多？`, student: '4', correct: '2', right: false, err: 'concept', ...patch });

describe('selected mistakes for a varied worksheet', () => {
  it('keeps exactly the selected questions, including their answers, across pages', () => {
    const selected = toggleMistake(toggleMistake([], attempt('8')), attempt('10'));
    expect(practiceForSelection(selected)).toMatchObject({ subject: 'math', skill: '移多补少', mistakes: [{ question: attempt('8').question, student: '4', correct: '2' }, { question: attempt('10').question, student: '4', correct: '2' }] });
    expect(toggleMistake(selected, attempt('8')).map((x) => x.id)).toEqual(['10']);
  });
  it('excludes correct answers and prevents mixing subjects or exceeding the request limit', () => {
    expect(toggleMistake([], attempt('1', { right: true }))).toEqual([]);
    const first = [attempt('1')];
    expect(toggleMistake(first, attempt('2', { subject: 'english' }))).toEqual(first);
    const fifty = Array.from({ length: 50 }, (_, i) => attempt(String(i)));
    expect(toggleMistake(fifty.slice(0, 49), fifty[49])).toEqual(fifty);
    expect(toggleMistake(fifty, attempt('51'))).toEqual(fifty);
    expect(practiceForSelection([])).toBeNull();
  });
});
