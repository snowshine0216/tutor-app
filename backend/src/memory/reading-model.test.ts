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

const two = { id: 'test', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  { sentence: 'Which is a fruit?', options: ['apple', 'ball'], kind: 'choose', answer: 'apple', meaning: '水果', prompt: '选哪个？' },
  { sentence: 'Which is a toy?', options: ['apple', 'ball'], kind: 'choose', answer: 'ball', meaning: '玩具', prompt: '选哪个？' },
] })) };
const moves = [
  { kind: 'answer', right: true, answer: 'apple' }, { kind: 'answer', right: false, answer: 'ball' },
  { kind: 'help' }, { kind: 'review' }, { kind: 'review' }, { kind: 'lost' },
] as const; // a repeated review is a retry; lost is a delivery that never reached the server

const product = <T,>(items: readonly T[], size: number): T[][] =>
  size === 0 ? [[]] : product(items, size - 1).flatMap(rest => items.map(item => [...rest, item]));

it('reading.receipt.source: two questions across a new session never double-save, overwrite manual or write vocabulary', () => {
  const db = openDb(':memory:');
  try {
    for (const trace of product(moves, 4)) {
      db.exec('DELETE FROM attempts; DELETE FROM reading_sessions; DELETE FROM knowledge');
      let page = { lesson: two, turns: [], solved: new Map<number, string>(), recorded: new Map<number, string>() };
      const receipts = trace.map((event, i) => {
        if (i === 2) page = { ...page, solved: new Map(), recorded: new Map() }; // a second session of the same lesson
        if (event.kind === 'lost') return null;
        recordTurn(db, page, 2, i % 2 ? { kind: 'help' } : { kind: 'answer', right: true, answer: 'ball' });
        return recordTurn(db, page, 1, event);
      });
      const rows = listAttempts(db).filter(a => a.question === 'Which is a fruit?');
      const label = JSON.stringify(trace.map(e => e.kind));
      expect(rows.length, label).toBeLessThanOrEqual(1);
      expect(rows.every(a => (a.failCount ?? 1) === 1), label).toBe(true);
      expect(listAttempts(db).filter(a => a.question === 'Which is a toy?').length, label).toBeLessThanOrEqual(1);
      expect(db.prepare('SELECT count(*) AS n FROM knowledge').get(), label).toMatchObject({ n: 0 });
      const own = receipts.flatMap(r => r ? [r.status] : []);
      const manual = own.indexOf('review');
      if (manual >= 0) expect(own.slice(manual).every(s => s !== 'help'), label).toBe(true); // late help never follows manual
    }
  } finally { db.close(); }
});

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
