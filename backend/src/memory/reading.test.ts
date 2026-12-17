import { it, expect } from 'vitest';
import { openDb } from '../store/db';
import { listAttempts } from './attempts';
import { recordReading } from './reading';
import { parseLesson, readPrompt } from '../brain/reading';

const sentence = 'I am Ben. This is my family photo. My father has a sister. Her name is Mary. Mary has a son, Jack. Jack is my ___.';
const lesson = { id: 'photo', ...parseLesson(JSON.stringify({ subject: 'english', questions: [{
  sentence, options: ['cousin','uncle','brother'], kind: 'choose', answer: 'cousin',
  keywords: [{word:'son',meaning:'儿子'}], meaning:'杰克是谁？', prompt:'谁？',
}] })) };

it('R77 keeps the first answer after help or a miss', () => {
  for (const help of ['', 'what does it mean?', "I don't understand", '什么意思']) {
    const db = openDb(':memory:');
    const save = (s: string) => recordReading(db, lesson, 1, s);
    save('请再读一遍');
    expect(listAttempts(db)).toEqual([]);
    if (help) {
      save(help);
      expect(listAttempts(db)[0].student).toBe('');
    }
    save('uncle');
    save('brother');
    save('cousin');
    expect(listAttempts(db)).toMatchObject([{ question: sentence, student:'uncle', correct:'cousin', right:false }]);
    db.close();
  }
});
it('R78 requires the complete passage', () => {
  expect(readPrompt('', '')).toContain('从第一句');
});

it('refreshes the added date and increments failCount when the same wrong question recurs in a later session', () => {
  const db = openDb(':memory:');
  const day1 = new Date('2026-12-10T10:00:00');
  const day2 = new Date('2026-12-17T09:00:00');
  const seen1 = new Map<number, string>();
  const first = recordReading(db, { ...lesson, id: 'photo-1' }, 1, 'uncle', true, day1, seen1);
  expect(first).toMatchObject({ saved: true, updated: false, failCount: 1, n: 1 });
  expect(listAttempts(db)).toMatchObject([{ day: '2026-12-10', failCount: 1, student: 'uncle' }]);

  // Same session repeat does not double-count
  expect(recordReading(db, { ...lesson, id: 'photo-1' }, 1, 'brother', true, day1, seen1)).toBeNull();
  expect(listAttempts(db)[0].failCount).toBe(1);

  // Later session refreshes date and increments failCount
  const seen2 = new Map<number, string>();
  const second = recordReading(db, { ...lesson, id: 'photo-2' }, 1, 'brother', true, day2, seen2);
  expect(second).toMatchObject({ saved: true, updated: true, failCount: 2, n: 1 });
  const rows = listAttempts(db);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ day: '2026-12-17', failCount: 2, student: 'uncle' });
  db.close();
});

it('explicit manual review click (记为待复习题) ensures is_right=0 in 错题库 even after a right answer with help', () => {
  const db = openDb(':memory:');
  const seen = new Map<number, string>();
  recordReading(db, lesson, 1, 'what does it mean?', false, new Date('2026-12-17T09:00:00'), seen);
  recordReading(db, lesson, 1, 'cousin', true, new Date('2026-12-17T09:01:00'), seen);
  expect(listAttempts(db)[0]).toMatchObject({ right: true, student: 'cousin' });

  const manual = recordReading(db, lesson, 1, undefined, false, new Date('2026-12-17T09:02:00'), seen);
  expect(manual).toMatchObject({ saved: true, updated: true, failCount: 1, n: 1 });
  expect(listAttempts(db)[0]).toMatchObject({ right: false, err: 'review' });
  db.close();
});
