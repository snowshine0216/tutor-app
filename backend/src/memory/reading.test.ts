import { OFF } from '../figures/feature';
import { it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../store/db';
import { listAttempts } from './attempts';
import { recordTurn } from './reading';
import { parseLesson, readPrompt } from '../brain/reading';
import { lesson, seedAttempt } from './reading-fixture';

const store = { feature: OFF, dataDir: '' };
const page = (id: string, recorded?: Map<number, string>) => ({ lesson: { ...lesson, id }, recorded });

it('R78 requires the complete passage', { meta: { guards: ['R78.1'] } }, () => {
  expect(readPrompt('')).toContain('从第一句');
});

it('refreshes the added date and increments failCount when the same open question is reviewed in a later session', { meta: { guards: ['R91.1'] } }, () => {
  const db = openDb(':memory:');
  const [day1, day2] = [new Date('2026-12-10T10:00:00'), new Date('2026-12-17T09:00:00')];
  const seen1 = new Map<number, string>();
  expect(recordTurn(db, store, page('photo-1', seen1), 1, day1)).toMatchObject({ saved: true, status: 'review', updated: false, failCount: 1, n: 1 });
  expect(listAttempts(db, OFF)).toMatchObject([{ day: '2026-12-10', failCount: 1, student: '', err: 'review' }]);
  // Same session repeat does not double-count
  expect(recordTurn(db, store, page('photo-1', seen1), 1, day1)).toMatchObject({ saved: true, status: 'review', updated: true, failCount: 1, n: 1 });
  expect(listAttempts(db, OFF)[0].failCount).toBe(1);
  // Later session refreshes date and increments failCount
  expect(recordTurn(db, store, page('photo-2', new Map()), 1, day2)).toMatchObject({ saved: true, status: 'review', updated: true, failCount: 2, n: 1 });
  expect(listAttempts(db, OFF)).toMatchObject([{ day: '2026-12-17', failCount: 2, err: 'review' }]);
  db.close();
});

it('explicit manual review click (记为待复习题) ensures is_right=0 in 错题库 even after a right answer with help', { meta: { guards: ['R93.2'] } }, () => {
  const db = openDb(':memory:');
  const seen = new Map<number, string>();
  seedAttempt(db, { id: 'old-right', lessonId: lesson.id, student: 'cousin', right: true, err: 'help', ts: new Date('2026-12-17T09:01:00') });
  expect(listAttempts(db, OFF)[0]).toMatchObject({ right: true, student: 'cousin' });

  const manual = recordTurn(db, store, page(lesson.id, seen), 1, new Date('2026-12-17T09:02:00'));
  expect(manual).toMatchObject({ saved: true, status: 'review', updated: true, failCount: 1, n: 1 });
  expect(listAttempts(db, OFF)[0]).toMatchObject({ right: false, err: 'review', student: 'cousin', manual: true });
  db.close();
});

it('B11 persists repeat identity across reopen without overwriting the first answer', { meta: { guards: ['R98.1'] } }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-attempt-'));
  const path = join(dir, 'synthetic.sqlite');
  let db = openDb(path);
  try {
    seedAttempt(db, { id: 'first-row', lessonId: 'first', student: 'uncle', right: false, err: 'wrong' });
    recordTurn(db, store, page('second'), 1);
    db.close();
    db = openDb(path);
    // The session map is deliberately absent after restart.
    recordTurn(db, store, page('second'), 1);
    recordTurn(db, store, page('second'), 1);
    expect(listAttempts(db, OFF)).toMatchObject([{ student: 'uncle', right: false, err: 'review', failCount: 2 }]);
    expect(listAttempts(db, OFF)).toHaveLength(1);
    recordTurn(db, store, page('third'), 1);
    expect(listAttempts(db, OFF)[0].failCount).toBe(3);
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

it('B11 rolls back an attempt when its durable identity cannot be saved', () => {
  const db = openDb(':memory:');
  try {
    db.exec("CREATE TRIGGER fail_identity BEFORE INSERT ON reading_sessions BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
    expect(() => recordTurn(db, store, { lesson }, 1)).toThrow('synthetic failure');
    expect(listAttempts(db, OFF)).toEqual([]);
    db.exec('DROP TRIGGER fail_identity');
    recordTurn(db, store, { lesson }, 1);
    expect(listAttempts(db, OFF)).toHaveLength(1);
    db.exec('DELETE FROM attempts');
    expect(db.prepare('SELECT * FROM reading_sessions').all()).toEqual([]);
  } finally { db.close(); }
});

it('B12 stores the calculator key when the supplied lesson answer disagrees', () => {
  const db = openDb(':memory:');
  const math = { id: 'math', ...parseLesson(JSON.stringify({ subject: 'math', questions: [{
    sentence: '7 + 6 =', meaning: '七加六', prompt: '试试看？', answer: '12', check: { kind: 'arith', expr: '7+6' },
  }] })) };
  try {
    recordTurn(db, store, { lesson: math }, 1);
    expect(listAttempts(db, OFF)).toMatchObject([{ student: '', correct: '13', right: false, err: 'review' }]);
  } finally { db.close(); }
});

it('B11 upgrades a legacy on-disk store and keeps its attempts and repeat counts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-legacy-'));
  const path = join(dir, 'synthetic.sqlite');
  let db = openDb(path);
  try {
    recordTurn(db, store, { lesson }, 1);
    // Emulate the previous schema, where the attempt exists without an alias table.
    db.exec('DROP TABLE reading_sessions; UPDATE schema_version SET version=7');
    db.close();
    db = openDb(path);
    recordTurn(db, store, { lesson }, 1);
    recordTurn(db, store, page('new-photo'), 1);
    expect(listAttempts(db, OFF)).toMatchObject([{ student: '', right: false, err: 'review', failCount: 2 }]);
    db.close();
    db = openDb(path);
    recordTurn(db, store, page('new-photo'), 1);
    expect(listAttempts(db, OFF)).toHaveLength(1);
    expect(listAttempts(db, OFF)[0].failCount).toBe(2);
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

it('T107 review #2: an old help row reviewed in a second lesson has status review, count 2, one row', { meta: { guards: ['R189.1'] } }, () => {
  const db = openDb(':memory:');
  try {
    seedAttempt(db, { id: 'old-help', lessonId: 'lesson-a', student: '', right: false, err: 'blank' });
    const res = recordTurn(db, store, page('lesson-b', new Map()), 1);
    expect(res?.status).toBe('review');
    expect(listAttempts(db, OFF)).toMatchObject([{ err: 'review', right: false, failCount: 2, manual: true }]);
    expect(listAttempts(db, OFF)).toHaveLength(1);
  } finally { db.close(); }
});
