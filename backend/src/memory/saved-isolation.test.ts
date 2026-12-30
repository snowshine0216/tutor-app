import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../store/db';
import { OFF } from '../figures/feature';
import { listAttempts, listAttemptsWithSaved, markReview, saveAttempts, toAttempt } from './attempts';
import { latestHomework, summarize } from './summary';
import { saveKnowledge, listKnowledge } from './knowledge';
import { linkedMistakes, forTopic, setLink, topicLookup, withStats } from './links';

const rngOf = (seed: number) => {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 0x100000000; };
};
const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
const questions = ['3+5=', '8+4=', '9-3=', '7+6=', '10○5+6', '看拼音写字 shù', 'Where are you from?'] as const;
const subjects = ['math', 'chinese', 'english'] as const;
const days = ['2026-12-15', '2026-12-18', '2026-12-20', '2026-12-25', '2026-12-28'] as const;

const insertAdded = (db: Db, id: string, kind: 'wrong' | 'right' | 'saved', subject: 'math' | 'chinese' | 'english', question: string, day: string, ts: number, topicId?: number) => {
  const right = kind === 'right';
  const err: string = kind === 'wrong' ? 'careless' : '';
  saveAttempts(db, [{ id, ts, day, source: 'practice', subject, skill: '未分类', question, student: kind === 'saved' ? '' : right ? '8' : '7', correct: kind === 'saved' ? '' : '8', right, err, failCount: 1 }]);
  db.prepare('INSERT INTO added_questions(attempt_id, kind, created) VALUES (?,?,?)').run(id, kind, ts);
  if (topicId) setLink(db, id, topicId, true);
  if (err === 'review') markReview(db, id, ts);
};

const snapshot = (db: Db, today: Date) => {
  const entries = listKnowledge(db);
  const attempts = listAttempts(db, OFF, Number.MAX_SAFE_INTEGER);
  return {
    summary: summarize(attempts, today, {}, topicLookup(db)),
    knowledge: withStats(db, OFF, entries),
    linkedMistakes: linkedMistakes(db, OFF, entries),
    byTopic: entries.map((e) => forTopic(db, OFF, e.id).map((a) => a.id)),
  };
};

const seedTopic = (db: Db, subject: typeof subjects[number]) =>
  (saveKnowledge(db, { subject, topic: `t-${subject}`, state: 'review', note: '', learnedOn: '2026-12-01', pitfalls: '' }, false, 1) as { id: number }).id;

const applyRandomOp = (r: () => number, dbs: readonly Db[], topics: readonly number[], ids: string[], i: number) => {
  const id = randomUUID();
  const ts = 1766000000000 + i * 1000;
  const day = pick(r, days), subj = pick(r, subjects), q = pick(r, questions);
  const roll = r();
  if (roll < 0.4) {
    const att = { ...toAttempt({ source: 'homework', subject: subj, skill: `t-${subj}`, question: q, student: '7', correct: '8', right: r() < 0.5, err: 'careless', worksheetId: r() < 0.5 ? 'w1' : 'w2' }, new Date(ts), id), day };
    dbs.forEach((db) => saveAttempts(db, [att]));
  } else if (roll < 0.65) {
    const att = { ...toAttempt({ source: 'practice', subject: subj, skill: `t-${subj}`, question: q, student: '8', correct: '8', right: r() < 0.5, err: 'concept' }, new Date(ts), id), day };
    dbs.forEach((db) => saveAttempts(db, [att]));
  } else {
    const kind = pick(r, ['wrong', 'right', 'saved'] as const);
    const topicId = r() < 0.5 ? topics[subjects.indexOf(subj)] : undefined;
    insertAdded(dbs[0], id, kind, subj, q, day, ts, topicId);
    if (kind !== 'saved') insertAdded(dbs[1], id, kind, subj, q, day, ts, topicId);
  }
  ids.push(id);
};

const maybeEditOrDelete = (r: () => number, dbs: readonly Db[], ids: readonly string[]) => {
  if (!ids.length) return;
  if (r() < 0.15) {
    const target = pick(r, ids), nextQ = pick(r, questions), nextErr = r() < 0.5 ? 'concept' : 'careless';
    dbs.forEach((db) => db.prepare('UPDATE attempts SET question=?, err=? WHERE id=?').run(nextQ, nextErr, target));
  }
  if (r() < 0.15) {
    const target = pick(r, ids);
    dbs.forEach((db) => {
      if (db.prepare('SELECT 1 FROM attempts WHERE id=?').get(target)) {
        db.prepare('INSERT OR IGNORE INTO deleted_attempts(id) VALUES(?)').run(target);
      }
    });
  }
};

const runTrial = (trial: number, today: Date) => {
  const r = rngOf(15700 + trial);
  const withSaved = openDb(':memory:'), withoutSaved = openDb(':memory:'), withoutOwn = openDb(':memory:');
  const dbs = [withSaved, withoutSaved, withoutOwn] as const;
  const topics = subjects.map((s) => seedTopic(withSaved, s));
  subjects.forEach((s) => { seedTopic(withoutSaved, s); seedTopic(withoutOwn, s); });
  const ids: string[] = [];
  Array.from({ length: 40 }, (_, i) => i).forEach((i) => {
    applyRandomOp(r, dbs, topics, ids, i);
    maybeEditOrDelete(r, dbs, ids);
  });
  expect(snapshot(withSaved, today)).toEqual(snapshot(withoutSaved, today));
  const hwIds = (db: Db) => latestHomework(listAttemptsWithSaved(db, OFF, Number.MAX_SAFE_INTEGER)).filter((a) => a.source === 'homework').map((a) => a.id).sort();
  expect(hwIds(withSaved)).toEqual(hwIds(withoutOwn));
  dbs.forEach((db) => db.close());
};

describe('T157 random isolation and homework visibility', () => {
  it('saved questions never change any figure and own questions never hide or show homework rows', { meta: { guards: ['R394.6'] }, timeout: 60_000 }, () => {
    const today = new Date('2026-12-29T08:00:00Z');
    Array.from({ length: 200 }, (_, trial) => trial).forEach((trial) => runTrial(trial, today));
  });
});
