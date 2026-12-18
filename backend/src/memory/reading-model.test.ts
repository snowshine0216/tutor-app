import { expect, it } from 'vitest';
import { openDb } from '../store/db';
import { parseLesson } from '../brain/reading';
import { listAttempts } from './attempts';
import { recordTurn } from './reading';

const lesson = { id: 'test', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  { sentence: 'Which is a fruit?', options: ['apple', 'ball'], kind: 'choose', answer: 'apple', meaning: '水果', prompt: '选哪个？' },
] })) };
const events = [
  { kind: 'answer', right: true, answer: 'apple' }, { kind: 'answer', right: false, answer: 'ball' },
  { kind: 'help' }, { kind: 'review' }, { kind: 'ignore' },
] as const;

it('G4 models first-answer and review history across every three-event sequence', () => {
  const db = openDb(':memory:');
  try {
    for (const a of events) for (const b of events) for (const c of events) {
      db.exec('DELETE FROM attempts');
      const page = { lesson, turns: [], solved: new Map<number, string>(), recorded: new Map<number, string>() };
      const trace = [a, b, c];
      for (const event of trace) recordTurn(db, page, 1, event);
      const first = trace.find(e => e.kind === 'answer');
      const manual = trace.some(e => e.kind === 'review');
      const help = trace.some(e => e.kind === 'help');
      const expected = manual || help || first?.right === false
        ? [{ student: first?.answer ?? '', right: !manual && first?.right === true, failCount: 1 }] : [];
      expect(listAttempts(db), JSON.stringify(trace)).toMatchObject(expected);
    }
  } finally { db.close(); }
});
