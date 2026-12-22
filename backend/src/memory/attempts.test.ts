import { OFF } from '../figures/feature';
import { describe, it, expect } from 'vitest';
import { openDb } from '../store/db';
import { saveAttempts, listAttempts, toAttempt } from './attempts';

describe('attempts store', () => {
  it('toAttempt stamps id, ts and the local day', () => {
    const at = toAttempt({ source: 'homework', subject: 'math', skill: 's', question: 'q', student: '1', correct: '2', right: false, err: 'careless' },
      new Date(2026, 11, 10, 23, 30), 'id1');
    expect(at).toMatchObject({ id: 'id1', day: '2026-12-10', ts: new Date(2026, 11, 10, 23, 30).getTime(), right: false });
  });
  it('saves and lists newest first', () => {
    const db = openDb(':memory:');
    const mk = (id: string, ts: number) => ({ id, ts, day: '2026-12-10', source: 'practice' as const, subject: 'math' as const,
      skill: 's', question: 'q', student: '1', correct: '1', right: true, err: '', level: 2, worksheetId: undefined });
    saveAttempts(db, [mk('a', 1), mk('b', 2)]);
    expect(listAttempts(db, OFF).map((x) => [x.id, x.right, x.level])).toEqual([['b', true, 2], ['a', true, 2]]);
  });
});
