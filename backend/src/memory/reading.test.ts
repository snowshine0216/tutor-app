import { it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../store/db';
import { listAttempts } from './attempts';
import { recordTurn } from './reading';
import { needsHelp } from '../brain/reading-intent';
import { assessTurn, type KeyedLesson } from '../brain/reading';

const recordReading = (
  db: ReturnType<typeof openDb>, lesson: KeyedLesson, n: number, said?: string,
  _checked = false, now = new Date(), recorded?: Map<number, string>,
) => {
  const page = { lesson, turns: [], recorded };
  const assessment = assessTurn(page, said ?? '', n);
  return recordTurn(db, page, n, said === undefined ? { kind: 'review' }
    : assessment.kind === 'verdict' ? { kind: 'answer', ...assessment.verdict }
    : { kind: needsHelp(said) ? 'help' : 'ignore' }, now);
};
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

it('B11 persists repeat identity across reopen without overwriting the first answer', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-attempt-'));
  const path = join(dir, 'synthetic.sqlite');
  let db = openDb(path);
  try {
    recordReading(db, { ...lesson, id: 'first' }, 1, 'uncle', true);
    recordReading(db, { ...lesson, id: 'second' }, 1, 'brother', true);
    db.close();
    db = openDb(path);
    // The session map is deliberately absent after restart.
    recordReading(db, { ...lesson, id: 'second' }, 1, 'brother', true);
    recordReading(db, { ...lesson, id: 'second' }, 1, 'cousin', true);
    expect(listAttempts(db)).toMatchObject([{ student: 'uncle', right: false, failCount: 2 }]);
    expect(listAttempts(db)).toHaveLength(1);
    recordReading(db, { ...lesson, id: 'third' }, 1, 'brother', true);
    expect(listAttempts(db)[0].failCount).toBe(3);
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

it('B11 rolls back an attempt when its durable identity cannot be saved', () => {
  const db = openDb(':memory:');
  try {
    db.exec("CREATE TRIGGER fail_identity BEFORE INSERT ON reading_sessions BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
    expect(() => recordReading(db, lesson, 1, 'uncle', true)).toThrow('synthetic failure');
    expect(listAttempts(db)).toEqual([]);
    db.exec('DROP TRIGGER fail_identity');
    recordReading(db, lesson, 1, 'uncle', true);
    expect(listAttempts(db)).toHaveLength(1);
    db.exec('DELETE FROM attempts');
    expect(db.prepare('SELECT * FROM reading_sessions').all()).toEqual([]);
  } finally { db.close(); }
});

it('B11 ignores rereads and first correct answers but fills an unanswered help row once', () => {
  const db = openDb(':memory:');
  try {
    for (const text of ['请再读一遍', 'cousin']) recordReading(db, lesson, 1, text);
    expect(listAttempts(db)).toEqual([]);
    recordReading(db, lesson, 1, '什么意思');
    recordReading(db, lesson, 1, 'cousin');
    recordReading(db, lesson, 1, 'uncle');
    expect(listAttempts(db)).toMatchObject([{ student: 'cousin', right: true, err: 'help', failCount: 1 }]);
  } finally { db.close(); }
});

it('B12 stores the calculator key when the supplied lesson answer disagrees', () => {
  const db = openDb(':memory:');
  const math = { id: 'math', ...parseLesson(JSON.stringify({ subject: 'math', questions: [{
    sentence: '7 + 6 =', meaning: '七加六', prompt: '试试看？', answer: '12', check: { kind: 'arith', expr: '7+6' },
  }] })) };
  try {
    recordReading(db, math, 1, '12', true);
    recordReading(db, math, 1, '13', true);
    expect(listAttempts(db)).toMatchObject([{ student: '12', correct: '13', right: false }]);
  } finally { db.close(); }
});

it('B11 upgrades a legacy on-disk store and keeps its attempts and repeat counts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-legacy-'));
  const path = join(dir, 'synthetic.sqlite');
  let db = openDb(path);
  try {
    recordReading(db, lesson, 1, 'uncle', true);
    // Emulate the previous schema, where the attempt exists without an alias table.
    db.exec('DROP TABLE reading_sessions; UPDATE schema_version SET version=7');
    db.close();
    db = openDb(path);
    expect(recordReading(db, lesson, 1, 'brother', true)).toBeNull();
    recordReading(db, { ...lesson, id: 'new-photo' }, 1, 'brother', true);
    expect(listAttempts(db)).toMatchObject([{ student: 'uncle', right: false, failCount: 2 }]);
    db.close();
    db = openDb(path);
    recordReading(db, { ...lesson, id: 'new-photo' }, 1, 'brother', true);
    expect(listAttempts(db)).toHaveLength(1);
    expect(listAttempts(db)[0].failCount).toBe(2);
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

it('records 意思呀 and before 是什么意思 as help without grading surrounding guesses, and skips uncertain/negated/skip inputs', () => {
  const db = openDb(':memory:');
  const fillLesson = { id: 'fill-mem', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
    { label: '15', kind: 'fill', sentence: 'Look and complete: sou___', options: [], meaning: '补全单词 soup', prompt: '缺哪个字母？', answer: 'p', accepted: ['soup'], evidence: 'soup' },
    { label: '16', kind: 'fill', sentence: 'Lucy washes her hands before dinner. What does Lucy do before dinner? ___', options: [], meaning: '露西晚饭前做什么？', prompt: '请回答？', answer: 'washes her hands', evidence: 'washes her hands' },
  ] })) };
  try {
    // Uncertain / negated / competing / skip / navigation inputs create no mistake
    for (const s of ['not p', 'p or b', 'bee', '下一题', '跳过', 'Yes', 'Yes.', 'No.', 'skip', 'next one']) {
      expect(recordReading(db, fillLesson, 1, s)).toBeNull();
    }
    expect(listAttempts(db)).toEqual([]);
    // Clear wrong letter creates one mistake
    expect(recordReading(db, fillLesson, 1, 'b 对吗')).toMatchObject({ saved: true, updated: false, failCount: 1, n: 1 });
    expect(listAttempts(db)).toMatchObject([{ student: 'b', correct: 'p', right: false }]);
    // Meaning request with surrounding guesses records help (student=''), never grades surrounding guess
    const helpRes = recordReading(db, fillLesson, 2, 'orange，before 是什么意思呀，apple');
    expect(helpRes).toMatchObject({ saved: true, updated: false, failCount: 1, n: 2 });
    const q2Row = listAttempts(db).find(a => a.question.includes('Lucy'));
    expect(q2Row).toMatchObject({ student: '', right: false, err: 'blank' });
  } finally { db.close(); }
});

it('G4 help followed by success cannot refresh an earlier miss', () => {
  const db = openDb(':memory:');
  try {
    recordReading(db, lesson, 1, 'uncle');
    const before = listAttempts(db);
    const next = { ...lesson, id: 'later' };
    recordReading(db, next, 1, '什么意思');
    recordReading(db, next, 1, 'cousin');
    expect(listAttempts(db).filter(row => !row.right)).toEqual(before);
    recordReading(db, next, 1, 'uncle');
    expect(listAttempts(db)[0].failCount).toBe(2);
  } finally { db.close(); }
});

it('T107 review #2: a manual review in a second lesson survives a refresh and a later correct answer, in storage and receipt', () => {
  const db = openDb(':memory:');
  const page = (id: string) => ({ lesson: { ...lesson, id }, turns: [], solved: new Map<number, string>(), recorded: new Map<number, string>() });
  const a = page('lesson-a');
  const b = page('lesson-b');
  expect(recordTurn(db, a, 1, { kind: 'help' })?.status).toBe('help');
  expect(recordTurn(db, b, 1, { kind: 'review' })?.status).toBe('review');
  expect(listAttempts(db)).toMatchObject([{ err: 'review', right: false, failCount: 2 }]);
  const answered = recordTurn(db, b, 1, { kind: 'answer', right: true, answer: 'cousin' });
  expect(answered?.status).toBe('review');
  expect(listAttempts(db)).toMatchObject([{ err: 'review', right: false, student: 'cousin' }]);
  expect(listAttempts(db)).toHaveLength(1);
});
