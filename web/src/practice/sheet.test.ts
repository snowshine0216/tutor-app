import { describe, it, expect } from 'vitest';
import type { PracticeItem } from '@tutor/shared';
import { boxify, buildSheet } from './sheet';

const it_ = (p: Partial<PracticeItem>): PracticeItem => ({ level: 1, q_zh: '8 + 5 = □', q_en: '', answer: '13', choices: [], ...p });
const opts = { childName: '小雨', date: new Date(2026, 11, 10), lang: 'zh' as const };

describe('boxify (answer boxes on paper)', () => {
  it('turns □, （ ）, ( ), ___ and "= ?" into a box', () => {
    expect(boxify('8 + 5 = □')).toEqual({ parts: ['8 + 5 = ', null, ''], trailing: false });
    expect(boxify('9 ○ 6 + 4')).toEqual({ parts: ['9 ○ 6 + 4'], trailing: true });
    expect(boxify('□ + 3 = 10')).toEqual({ parts: ['', null, ' + 3 = 10'], trailing: false });
    expect(boxify('12 - （ ） = 5').parts).toEqual(['12 - ', null, ' = 5']);
    expect(boxify('15 - 9 = ?').parts).toEqual(['15 - 9 = ', null, '']);
    expect(boxify('c___t').parts).toEqual(['c', null, 't']);
  });
  it('a word problem without a blank gets a trailing answer box', () => {
    expect(boxify('小猫有 9 条鱼，又钓了 4 条，一共有几条？')).toEqual({ parts: ['小猫有 9 条鱼，又钓了 4 条，一共有几条？'], trailing: true });
  });
});

describe('buildSheet', () => {
  it('a maths word problem gets 列式 and 答 boxes instead of one trailing box', () => {
    const s = buildSheet({ subject: 'math', skill: 'x', items: [it_({ q_zh: '小猫钓了 8 条鱼，又钓了 5 条。一共几条？' }), it_({ q_zh: '9 ○ 6', choices: ['>', '<', '='] })] }, opts);
    expect(s.sections[0].questions.map((q) => [q.word, q.trailing])).toEqual([[true, false], [false, false]]);
  });
  const items = [1, 2, 3, 4, 5, 6].map((level) => it_({ level, answer: String(level) }));
  it('title, name, date and A/B sections split by level', () => {
    const s = buildSheet({ subject: 'math', skill: '进位加法', items, tip: null }, opts);
    expect(s).toMatchObject({ title: '进位加法', name: '小雨', date: '2026-12-10', tip: null });
    expect(s.sections.map((x) => [x.key, x.title, x.questions.map((q) => q.n)])).toEqual([
      ['A', '基础练习', [1, 2, 3]], ['B', '挑战一下', [4, 5, 6]],
    ]);
    expect(s.answers).toEqual([1, 2, 3, 4, 5, 6].map((n) => ({ n, answer: String(n) })));
  });
  it('one section when every question is the same level band', () => {
    const s = buildSheet({ subject: 'math', skill: 'x', items: [it_({}), it_({})] }, opts);
    expect(s.sections).toHaveLength(1);
  });
  it('questions carry boxes and choices; the tip passes through', () => {
    const tip = { zh: '凑十法', examples: ['9 + 1 = 10'], mistake: '9 + 4 = 12' };
    const s = buildSheet({ subject: 'math', skill: '比大小', items: [it_({ q_zh: '9 ○ 6', answer: '>', choices: ['>', '<', '='] })], tip }, opts);
    expect(s.sections[0].questions[0]).toMatchObject({ n: 1, parts: ['9 ○ 6'], trailing: false, choices: ['>', '<', '='] });
    expect(s.tip).toEqual(tip);
  });
  it('R94: english sheet has NO Chinese gloss, NO topic subtitle, and English section titles', () => {
    const s = buildSheet({ subject: 'english', skill: '知识库综合练习', items: [
      it_({ level: 1, topic: 'Food – orange, bread', q_en: 'What colour is the sky?', q_zh: '天空是什么颜色？', answer: 'blue' }),
      it_({ level: 5, topic: 'My toys – car', q_en: 'Write the missing letter: c _ r', q_zh: '看图选字母', answer: 'a' }),
    ] }, { ...opts, childName: '', date: new Date(2026, 0, 2) });
    expect(s.title).toBe('English Practice Worksheet');
    expect(s.sections.map((x) => x.title)).toEqual(['Warm-up', 'Challenge']);
    expect(s.sections[0].questions[0]).toMatchObject({ parts: ['What colour is the sky?'], sub: '', trailing: true });
    expect(s.sections[0].questions[0]).not.toHaveProperty('topic');
    expect(s.sections[1].questions[0].parts).toEqual(['Write the missing letter: c ', null, ' r']);
    expect(s.name).toBe('');
    expect(s.date).toBe('2026-01-02');
  });
  it('R94: strips per-question topic subtitles for ALL subjects (math, chinese, english)', () => {
    const s = buildSheet({ subject: 'math', skill: '20以内加法', items: [it_({ topic: '进位加法 · 凑十法' })] }, opts);
    expect(s.sections[0].questions[0]).not.toHaveProperty('topic');
  });
});

it('carries the custom worksheet introduction before all printable questions', () => {
  const intro = [{ title: '知识点总结', body: '加法\n\n减法' }, { title: '解题方法提示', body: '先读清题目。' }];
  const sheet = buildSheet({ subject: 'math', skill: '知识库综合练习', intro, items: Array.from({ length: 12 }, () => it_({})) }, opts);
  expect(sheet.intro).toEqual(intro);
  expect(sheet.sections.flatMap(s => s.questions)).toHaveLength(12);
  expect(sheet.answers).toHaveLength(12);
});
