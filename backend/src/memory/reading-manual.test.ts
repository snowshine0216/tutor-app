import { OFF } from '../figures/feature';
import { it, expect } from 'vitest';
import { openDb } from '../store/db';
import { listAttempts } from './attempts';
import { recordTurn } from './reading';
import { lesson } from './reading-fixture';

it('T107 review N1: a wrong first answer after a manual review keeps review in storage and receipt and records the answer once', () => {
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
