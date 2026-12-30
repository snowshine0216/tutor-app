import { expect, it } from 'vitest';
import { OFF } from '../figures/feature';
import { parseLesson } from '../brain/reading';
import { openDb, type Db } from '../store/db';
import { listAttempts, listAttemptsWithSaved, saveAttempts, toAttempt } from './attempts';
import { recordTurn } from './reading';
import { latestHomework } from './summary';

const WS = 'bbbbbbbbbbbbbbbb';
const Q1 = { source: 'homework' as const, subject: 'math' as const, skill: '加法', question: '8 + 5 =', student: '12', correct: '13', right: false, err: 'careless', worksheetId: WS };
const Q2 = { source: 'homework' as const, subject: 'math' as const, skill: '加法', question: '9 + 4 =', student: '13', correct: '13', right: true, err: '', worksheetId: WS };
const t = (day: number) => new Date(2026, 11, day, 10);
const lesson = (id: string, sentence: string, answer: string) => ({
  id, ...parseLesson(JSON.stringify({
    subject: 'math', questions: [{ sentence, options: [], kind: 'other', answer, meaning: '算', prompt: '几？' }],
  })),
});
const ctx = (id: string, sentence: string, answer: string) => ({ lesson: lesson(id, sentence, answer), turns: [], recorded: new Map(), solved: new Map() });
const store = { dataDir: '', feature: OFF };
const checkRow = (db: Db, id: string) => db.prepare('SELECT ts FROM attempt_checks WHERE attempt_id = ?').get(id) as { ts: number } | undefined;

const checkRefreshAndRepeat = (db: Db) => {
  saveAttempts(db, [toAttempt(Q1, t(10), 'a1')]);
  expect(listAttempts(db, OFF)[0].checkTs).toBeUndefined();
  expect(listAttemptsWithSaved(db, OFF)[0].checkTs).toBeUndefined();
  expect(checkRow(db, 'a1')).toBeUndefined();
  // First refresh by 答错 stores original check time.
  recordTurn(db, store, ctx('l1', Q1.question, Q1.correct), 1, { kind: 'answer', answer: '11', right: false }, t(11));
  expect(checkRow(db, 'a1')).toEqual({ ts: t(10).getTime() });
  expect(listAttempts(db, OFF)[0].checkTs).toBe(t(10).getTime());
  expect(listAttemptsWithSaved(db, OFF)[0].checkTs).toBe(t(10).getTime());
  // Second refresh by 记为待复习题 keeps the first check time.
  recordTurn(db, store, ctx('l2', Q1.question, Q1.correct), 1, { kind: 'review' }, t(12));
  expect(checkRow(db, 'a1')).toEqual({ ts: t(10).getTime() });
  expect(listAttempts(db, OFF)[0].ts).toBe(t(12).getTime());
};

const checkTouchDate = (db: Db) => {
  const page = ctx('lt', '2 + 2 =', '4');
  recordTurn(db, store, page, 1, { kind: 'help', solved: '4' }, t(2));
  const touchId = 'reading-lt-1';
  expect(checkRow(db, touchId)).toBeUndefined();
  expect(listAttempts(db, OFF).find((r) => r.id === touchId)?.right).toBe(true);
  recordTurn(db, store, page, 1, { kind: 'review' }, t(8));
  expect(checkRow(db, touchId)).toEqual({ ts: t(2).getTime() });
  expect(listAttempts(db, OFF).find((r) => r.id === touchId)?.ts).toBe(t(8).getTime());
  // Refreshing a touchDate row (fail_count still 1) keeps the original check time via INSERT OR IGNORE.
  recordTurn(db, store, ctx('lt2', '2 + 2 =', '4'), 1, { kind: 'answer', answer: '5', right: false }, t(9));
  expect(checkRow(db, touchId)).toEqual({ ts: t(2).getTime() });
};

const checkOlderAndTouchDate = () => {
  const db = openDb(':memory:');
  try {
    saveAttempts(db, [toAttempt({ ...Q1, question: '3 + 4 =', correct: '7', student: '6' }, t(1), 'old1')]);
    saveAttempts(db, [toAttempt(Q2, t(5), 'new-ok')]);
    // Refreshing a row of an older check stores the older check ts, and stays visible because its new ts >= 5.
    recordTurn(db, store, ctx('lo', '3 + 4 =', '7'), 1, { kind: 'review' }, t(6));
    expect(checkRow(db, 'old1')).toEqual({ ts: t(1).getTime() });
    expect(latestHomework(listAttempts(db, OFF)).map((r) => r.id).sort()).toEqual(['new-ok', 'old1']);
    checkTouchDate(db);
  } finally { db.close(); }
};

const checkPreStep21AndCascadeAndRollback = (db: Db) => {
  // Pre-step-21 row (fail_count > 1, no attempt_checks line): refreshing stores nothing.
  saveAttempts(db, [{ ...toAttempt({ ...Q1, question: '6 + 6 =', correct: '12', student: '11' }, t(9), 'pre'), failCount: 2 }]);
  recordTurn(db, store, ctx('lp', '6 + 6 =', '12'), 1, { kind: 'answer', answer: '10', right: false }, t(15));
  expect(checkRow(db, 'pre')).toBeUndefined();
  // Delete cascades.
  db.prepare('DELETE FROM attempts WHERE id = ?').run('a1');
  expect(checkRow(db, 'a1')).toBeUndefined();
  // Rolled back transaction leaves no attempt_checks row.
  saveAttempts(db, [toAttempt({ ...Q1, question: '1 + 1 =', correct: '2', student: '3' }, t(3), 'rb')]);
  db.exec('CREATE TRIGGER fail_rb BEFORE UPDATE ON attempts WHEN NEW.id = \'rb\' BEGIN SELECT RAISE(ABORT, \'boom\'); END');
  expect(() => recordTurn(db, store, ctx('lr', '1 + 1 =', '2'), 1, { kind: 'review' }, t(16))).toThrow('boom');
  expect(checkRow(db, 'rb')).toBeUndefined();
  db.exec('DROP TRIGGER fail_rb');
};

it('SHEET: attempt_checks records first check ts on refresh and touchDate, skips legacy rows, cascades and rolls back', { meta: { guards: ['R398.11'] } }, () => {
  const db = openDb(':memory:');
  try {
    checkRefreshAndRepeat(db);
    checkPreStep21AndCascadeAndRollback(db);
  } finally { db.close(); }
  checkOlderAndTouchDate();
});
