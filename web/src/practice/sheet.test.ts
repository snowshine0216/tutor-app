import { describe, it, expect } from 'vitest';
import type { PracticeItem } from '@tutor/shared';
import { buildSheet } from './sheet';

const it_ = (p: Partial<PracticeItem>): PracticeItem => ({ level: 1, q_zh: '8 + 5 = □', q_en: '', answer: '13', choices: [], ...p });

describe('buildSheet', () => {
  it('math: name, date, numbered questions with answer lines, answer key', () => {
    const s = buildSheet({ subject: 'math', skill: '进位加法', items: [it_({}), it_({ q_zh: '9 ○ 6', answer: '>', choices: ['>', '<', '='] })] },
      { childName: '小雨', date: new Date(2026, 11, 10), lang: 'zh' });
    expect(s.title).toBe('进位加法 · 练习卷');
    expect(s.name).toBe('小雨');
    expect(s.date).toBe('2026-12-10');
    expect(s.questions).toEqual([
      { n: 1, text: '8 + 5 = □', sub: '', choices: [] },
      { n: 2, text: '9 ○ 6', sub: '', choices: ['>', '<', '='] },
    ]);
    expect(s.answers).toEqual(['13', '>']);
  });
  it('english: English question with the Chinese gloss; blank name line when unset', () => {
    const s = buildSheet({ subject: 'english', skill: '颜色 Colours', items: [it_({ q_en: 'What colour is the sky?', q_zh: '天空是什么颜色？', answer: 'blue' })] },
      { childName: '', date: new Date(2026, 0, 2), lang: 'zh' });
    expect(s.questions[0]).toMatchObject({ text: 'What colour is the sky?', sub: '天空是什么颜色？' });
    expect(s.name).toBe('');
    expect(s.date).toBe('2026-01-02');
  });
});
