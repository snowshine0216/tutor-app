import { OFF } from '../figures/feature';
import { it, expect } from 'vitest';
import { openDb } from '../store/db';
import { listAttempts } from './attempts';
import { recordTurn } from './reading';
import { decideReadingAttempt } from './reading-decision';
import { lesson } from './reading-fixture';

it('T107 review N1: a wrong first answer after a manual review keeps review in storage and receipt and records the answer once', { meta: { guards: ['R204.1'] } }, () => {
  const db = openDb(':memory:');
  const page = { lesson, turns: [], solved: new Map<number, string>(), recorded: new Map<number, string>() };
  expect(recordTurn(db, { feature: OFF, dataDir: '' }, page, 1, { kind: 'review' })?.status).toBe('review');
  const wrong = recordTurn(db, { feature: OFF, dataDir: '' }, page, 1, { kind: 'answer', right: false, answer: 'uncle' });
  expect(wrong?.status).toBe('review');
  expect(listAttempts(db, OFF)).toMatchObject([{ err: 'review', right: false, student: 'uncle', failCount: 1 }]);
  recordTurn(db, { feature: OFF, dataDir: '' }, page, 1, { kind: 'answer', right: false, answer: 'brother' });
  expect(listAttempts(db, OFF)).toMatchObject([{ err: 'review', student: 'uncle' }]);
  db.close();
});

it('M1 wrong then review stays manual after a wrong answer in lesson two', { meta: { guards: ['R213.1'] } }, () => {
  const db = openDb(':memory:');
  try {
    const first = { lesson, turns: [] };
    const second = { lesson: { ...lesson, id: 'next' }, turns: [] };
    const wrong = { kind: 'answer', right: false, answer: 'uncle' } as const;
    const receipts = [recordTurn(db, { feature: OFF, dataDir: '' }, first, 1, wrong), recordTurn(db, { feature: OFF, dataDir: '' }, first, 1, { kind: 'review' }),
      recordTurn(db, { feature: OFF, dataDir: '' }, second, 1, wrong)];
    expect(listAttempts(db, OFF)[0].err).toBe('review');
    expect(listAttempts(db, OFF)).toMatchObject([{ failCount: 2, student: 'uncle' }]);
    expect(receipts.map(r => r?.status)).toEqual(['wrong', 'review', 'review']);
  } finally { db.close(); }
});

it('M1 follows the manual flag even when the displayed error disagrees', () => {
  const db = openDb(':memory:');
  try {
    const page = { lesson, turns: [] };
    recordTurn(db, { feature: OFF, dataDir: '' }, page, 1, { kind: 'help' });
    db.exec("UPDATE attempts SET err='review'");
    const answer = { kind: 'answer', right: false, answer: 'uncle' } as const;
    expect(recordTurn(db, { feature: OFF, dataDir: '' }, page, 1, answer)?.status).toBe('wrong');
    recordTurn(db, { feature: OFF, dataDir: '' }, page, 1, { kind: 'review' });
    db.exec("UPDATE attempts SET err='wrong'");
    const next = { ...page, lesson: { ...lesson, id: 'next' } };
    expect(recordTurn(db, { feature: OFF, dataDir: '' }, next, 1, answer)?.status).toBe('review');
    expect(listAttempts(db, OFF)[0].err).toBe('review');
  } finally { db.close(); }
});

it('manual session protects a first answer even without a matching prior', () => {
  const session = { id: 'a', ts: 1, day: '2026-12-22', source: 'homework', subject: 'english', skill: 'read',
    question: 'A', student: '', correct: 'y', right: false, err: 'blank', manual: true } as const;
  const event = { kind: 'answer', answer: 'x', right: false } as const;
  expect(decideReadingAttempt(event, session)).toMatchObject({ manual: true, outcome: 'wrong', action: { kind: 'fill' } });
});

it('a refresh carries the stored classification separately from the first outcome', () => {
  const prior = { id: 'a', ts: 1, day: '2026-12-22', source: 'homework', subject: 'english', skill: 'read',
    question: 'A', student: 'x', correct: 'y', right: false, err: 'help' } as const;
  const event = { kind: 'answer', answer: 'z', right: false } as const;
  expect(decideReadingAttempt(event, undefined, prior)).toMatchObject({ outcome: 'wrong', classification: 'help', manual: false });
});
