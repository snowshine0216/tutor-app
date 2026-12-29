import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';
import { explanationsPage, recordExplanation } from './explained';
import { sameQuestion } from './question';

const question = { subject: 'math' as const, question: '数一数，有几个正方体？' };
const first = new Date(2026, 11, 20, 12);
const next = new Date(2026, 11, 22, 12);
const late = new Date(2026, 11, 23, 12);

it('keeps the receipt across database reopen and refreshes the date only for a new reading', { meta: { guards: ['R363.16'] } }, () => {
  const { dataDir } = testConfig();
  const path = join(dataDir, 'proof.sqlite');
  onTestFinished(() => rmSync(dataDir, { recursive: true, force: true }));
  const db = openDb(path);
  expect(recordExplanation(db, { id: 'photo1', n: 1 }, question, first)).toBe(1);
  db.close();
  const reopened = openDb(path);
  try {
    expect(recordExplanation(reopened, { id: 'photo1', n: 1 }, question, next)).toBe(1);
    expect(recordExplanation(reopened, { id: 'photo1', n: 2 }, question, next)).toBe(1);
    expect(explanationsPage(reopened, {}, 1).rows[0]).toMatchObject({ day: '2026-12-20', count: 1 });
    expect(recordExplanation(reopened, { id: 'photo2', n: 1 }, question, next)).toBe(2);
    expect(recordExplanation(reopened, { id: 'photo1', n: 1 }, question, late)).toBe(2);
    expect(explanationsPage(reopened, {}, 1).rows[0]).toMatchObject({ day: '2026-12-22', count: 2 });
    expect(reopened.prepare('SELECT first_at FROM explained_questions').get()).toEqual({ first_at: first.getTime() });
  } finally { reopened.close(); }
});

const tempDb = () => {
  const { dataDir } = testConfig();
  const db = openDb(join(dataDir, 'proof.sqlite'));
  onTestFinished(() => { db.close(); rmSync(dataDir, { recursive: true, force: true }); });
  return db;
};

it('keeps questions with different numbers apart even on the same figure occurrence with a missing hash', { meta: { guards: ['R363.20'] } }, () => {
  const db = tempDb();
  const withHash = { subject: 'math' as const, question: '有 12 个正方体？', figure: { key: 'photoA|1||abc123', missing: false } };
  const missingHash = { subject: 'math' as const, question: '有 18 个正方体？', figure: { key: 'photoA|1||', missing: true } };
  expect(recordExplanation(db, { id: 'p1', n: 1 }, withHash, first)).toBe(1);
  expect(recordExplanation(db, { id: 'p2', n: 1 }, missingHash, next)).toBe(1);
  expect(explanationsPage(db, {}, 1).total).toBe(2);
});

it('rolls back the new explanation row when recording its reading receipt fails', { meta: { guards: ['R363.22'] } }, () => {
  const db = tempDb();
  db.exec(`CREATE TRIGGER fail_receipt BEFORE INSERT ON explained_readings WHEN NEW.reading_id = 'fail-1'
    BEGIN SELECT RAISE(ABORT, 'boom'); END;`);
  expect(() => recordExplanation(db, { id: 'fail-1', n: 1 }, question, first)).toThrow(/boom/);
  expect(db.prepare('SELECT count(*) AS n FROM explained_questions').get()).toEqual({ n: 0 });
  expect(db.prepare('SELECT count(*) AS n FROM explained_readings').get()).toEqual({ n: 0 });
  expect(recordExplanation(db, { id: 'ok-1', n: 1 }, question, first)).toBe(1);
  db.exec(`CREATE TRIGGER fail_update BEFORE INSERT ON explained_readings WHEN NEW.reading_id = 'fail-2'
    BEGIN SELECT RAISE(ABORT, 'boom-update'); END;`);
  expect(() => recordExplanation(db, { id: 'fail-2', n: 1 }, question, next)).toThrow(/boom-update/);
  expect(explanationsPage(db, {}, 1).rows[0]).toMatchObject({ day: '2026-12-20', count: 1 });
});

it('separates explained questions with different operators while keeping normalised and reworded ones together', { meta: { guards: ['R363.23'] } }, () => {
  const db = tempDb();
  const ask = (id: string, text: string) => recordExplanation(db, { id, n: 1 }, { subject: 'math', question: text }, first);
  expect(ask('r1', '计算 12+5 等于多少？')).toBe(1);
  expect(ask('r2', '计算 12-5 等于多少？')).toBe(1);
  expect(ask('r3', '计算 12−5 等于多少？')).toBe(2);
  expect(ask('r4', '计算 12×5 等于多少？')).toBe(1);
  expect(ask('r5', '计算 12*5 等于多少？')).toBe(2);
  expect(ask('r6', '计算 12÷5 等于多少？')).toBe(1);
  expect(ask('r7', '计算 12/5 等于多少？')).toBe(2);
  expect(ask('r8', '请计算 12+5 等于多少？')).toBe(2);
  expect(ask('r9', '计算 12＋5 等于多少？')).toBe(3);
  expect(explanationsPage(db, {}, 1).total).toBe(4);
  expect(sameQuestion('计算 12+5 等于多少？', '计算 12-5 等于多少？')).toBe(true);
});

it('treats every dash as one minus sign and sees the sign before the first number', { meta: { guards: ['R363.27'] } }, () => {
  const db = tempDb();
  const ask = (id: string, text: string) => recordExplanation(db, { id, n: 1 }, { subject: 'math', question: text }, first);
  expect(ask('r1', '计算 12-5 等于多少？')).toBe(1);
  expect(ask('r2', '计算 12–5 等于多少？')).toBe(2);
  expect(ask('r3', '计算 12 — 5 等于多少？')).toBe(3);
  expect(ask('r4', '在方框里填上合适的数：□+5=12')).toBe(1);
  expect(ask('r5', '在方框里填上合适的数：□-5=12')).toBe(1);
  expect(ask('r6', '在方框里填上合适的数：□ + 5 = 12')).toBe(2);
});
