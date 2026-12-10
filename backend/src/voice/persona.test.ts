import { describe, it, expect } from 'vitest';
import { personaFor, READ_ALOUD } from './persona';

describe('personaFor (voice instructions from Settings)', () => {
  const p = personaFor({ tutorName: '喵老师', childName: '小雨' });
  it('names the tutor and the child, and keeps to the house rules', () => {
    expect(p).toContain('你是喵老师');
    expect(p).toContain('小雨');
    expect(p).toMatch(/一年级/);
    expect(p).toMatch(/默认说简体中文/);
    expect(p).toMatch(/英语课用英语/);
    expect(p).toMatch(/不要直接说答案/);
    expect(p).toMatch(/先确认/); // never mark wrong before confirming the reading
    expect(p).toMatch(/计算器/); // the calculator result wins
  });
  it('tells the tutor when to use each tool, and that record_attempt judges answers', () => {
    ['check_homework', 'make_practice', 'get_learner_summary', 'record_attempt'].forEach((t) => expect(p).toContain(t));
    expect(p).toMatch(/record_attempt[^\n]*不要自己判断/);
    expect(p).toMatch(/我拍好了[^\n]*check_homework/); // she can give the photo first, then say so
  });
  it('works without a child name', () => {
    expect(personaFor({ tutorName: '喵老师', childName: '' })).toContain('小朋友');
  });
  it('the read-aloud persona only reads the text as given', () => {
    expect(READ_ALOUD).toMatch(/一字不差/);
  });
});
