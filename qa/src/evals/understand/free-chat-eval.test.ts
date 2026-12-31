import { describe, expect, it } from 'vitest';
import { checkTalk, shouldExpectWholeMeaning } from './checks';
import { checkPhotoSheet } from './photo';
import { childEventsFor } from './scripted-child';
import type { TalkRecord, UnderstandCaseDef, UnderstandSheetDef } from './types';

const enChoice: UnderstandCaseDef = {
  id: 'en1', kind: 'english', subject: 'english',
  sentence: 'She ___ my teacher.',
  options: ['am', 'is', 'are'], answer: 'is', check: { kind: 'none' },
  keywords: [{ word: 'teacher', meaning: '老师' }],
  parts: [{ id: 'who', text: 'She 是她' }, { id: 'asks', text: '问空里填哪个词' }],
  meaning: '她是我的老师，空里填哪个词？', child: 'dont_twice',
};

describe('understand eval free-chat coverage (F7)', () => {
  it('expects whole meaning only on the turn that asks or is a second 我不懂, not later turns', () => {
    expect(shouldExpectWholeMeaning('我不懂', 1, true)).toBe(false);
    expect(shouldExpectWholeMeaning('我还是不懂', 2, true)).toBe(true);
    expect(shouldExpectWholeMeaning('你好', 2, false)).toBe(false);
    expect(shouldExpectWholeMeaning('digit 什么意思', 2, false)).toBe(false);
    expect(shouldExpectWholeMeaning('这句话是什么意思', 0, false)).toBe(true);
  });

  it('continues scripted dont_twice talks after the second 我不懂', () => {
    const events = childEventsFor(enChoice);
    expect(events.length).toBeGreaterThanOrEqual(4);
    expect(events[0]).toEqual({ type: 'dont_understand' });
    expect(events[1]).toEqual({ type: 'child', text: '我还是不懂' });
  });

  it('accepts natural English replies with common words on am/is/are choice questions', () => {
    const talk: TalkRecord = {
      id: 'en1', question: enChoice.sentence, options: enChoice.options, answer: enChoice.answer,
      keywords: enChoice.keywords, meaning: enChoice.meaning, parts: enChoice.parts, ended: true, childTurns: 2,
      lines: [
        { text: 'teacher 老师。哪里不明白？随便问我。', question: '', expectWholeMeaning: false },
        { text: 'This is a sentence about a teacher.', question: '', expectWholeMeaning: false },
        { text: 'The word teacher is 老师。', question: '', expectWholeMeaning: false },
      ],
      turns: [
        { role: 'tutor', text: 'teacher 老师。哪里不明白？随便问我。' },
        { role: 'child', text: 'teacher 是什么意思？' },
        { role: 'tutor', text: 'This is a sentence about a teacher.' },
        { role: 'child', text: '再说一遍' },
        { role: 'tutor', text: 'The word teacher is 老师。' },
      ],
    };
    expect(checkTalk(enChoice, 'p3', talk).checks['no-answer']).toEqual({ ok: true });
  });

  it('reads a blank of any width as the same blank, and still sees a changed word', () => {
    const sheet = { id: 'p3', subject: 'english', cases: [enChoice] } as unknown as UnderstandSheetDef;
    const read = (sentence: string) => checkPhotoSheet(sheet, {
      subject: 'english', questions: [{ sentence, options: enChoice.options, answer: 'is' }],
    } as unknown as Parameters<typeof checkPhotoSheet>[1]).questions[0]?.sentenceOk;
    expect(read('She ______ my teacher.')).toBe(true);
    expect(read('She ___ a teacher.')).toBe(false);
  });
});
