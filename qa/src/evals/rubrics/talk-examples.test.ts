import { describe, expect, it } from 'vitest';
import { pickTalks, showTalk, type TalkView } from './talk-examples';

const talk = (over: Partial<TalkView> & Pick<TalkView, 'caseId' | 'slot'>): TalkView => ({
  question: '13 - 8 = □', student: '6', correct: '5', planned: true, noteFits: false,
  turns: [
    { role: 'tutor', text: '13 的个位是 3，3 够减 8 吗？' },
    { role: 'child', text: '我写在小纸条上了，⟦不够⟧', event: 'right' },
  ],
  ...over,
});

describe('talk examples', () => {
  it('SHEET: T-lead takes different questions first, then a second talk only when needed', { meta: { guards: ['R371.13'] } }, () => {
    const pool = [
      talk({ caseId: 'm1', slot: 1 }), talk({ caseId: 'm1', slot: 2 }),
      talk({ caseId: 'm2', slot: 1 }), talk({ caseId: 'c2', slot: 1, planned: false, turns: [] }),
    ];
    expect(pickTalks('T-lead', pool, 2).map((t) => `${t.caseId}#${t.slot}`)).toEqual(['m1#1', 'm2#1']);
    expect(pickTalks('T-lead', pool, 3).map((t) => `${t.caseId}#${t.slot}`)).toEqual(['m1#1', 'm2#1', 'm1#2']);
  });

  it('SHEET: a talk row is plain lines a parent can read, without markers or a script name', { meta: { guards: ['R371.14'] } }, () => {
    const show = showTalk('T-lead', talk({ caseId: 'm1', slot: 1 }));
    expect(show).toBe([
      '题目：13 - 8 = □', '她写的：6', '正确答案：5',
      '喵老师：13 的个位是 3，3 够减 8 吗？', '她：我写在小纸条上了，不够',
    ].join('\n'));
    expect(show).not.toMatch(/always_right|PASS|FAIL|⟦|⟧/);
  });

  it('SHEET: T-answer is one row per question or dont_understand, with the lines around it', { meta: { guards: ['R371.15'] } }, () => {
    const asked = talk({
      caseId: 'm1', slot: 2,
      turns: [
        { role: 'tutor', text: '3 够减 8 吗？' },
        { role: 'child', text: '为什么不用 3 减？', event: 'question' },
        { role: 'tutor', text: '3 个不够拿走 8 个。3 够减 8 吗？' },
      ],
    });
    const rows = pickTalks('T-answer', [asked], 20);
    expect(rows).toHaveLength(1);
    expect(showTalk('T-answer', rows[0])).toContain('她：为什么不用 3 减？');
    expect(showTalk('T-answer', rows[0]).split('\n')).toHaveLength(6);
  });

  it('SHEET: K-use keeps talks whose plan uses a fitting note and shows 学习记录', { meta: { guards: ['R371.16'] } }, () => {
    const used = talk({
      caseId: 'm1', slot: 1, noteFits: true,
      note: { topic: '破十法', state: 'learned', note: '先把十几分成 10 和几。' },
    });
    expect(pickTalks('K-use', [used, talk({ caseId: 'm4', slot: 1 })], 20)).toEqual([used]);
    expect(showTalk('K-use', used)).toContain('学习记录：破十法，learned，先把十几分成 10 和几。');
  });
});
