// Shared fixture for the reading recorder tests.
import { parseLesson } from '../brain/reading';
import type { Db } from '../store/db';
import { markReview, saveAttempts, toAttempt } from './attempts';

const sentence = 'I am Ben. This is my family photo. My father has a sister. Her name is Mary. Mary has a son, Jack. Jack is my ___.';
export const lesson = { id: 'photo', ...parseLesson(JSON.stringify({ subject: 'english', questions: [{
  sentence, options: ['cousin', 'uncle', 'brother'], kind: 'choose', answer: 'cousin',
  keywords: [{ word: 'son', meaning: '儿子' }], meaning: '杰克是谁？', prompt: '谁？',
}] })) };

type SeedOpts = {
  id: string; lessonId?: string; n?: number; question?: string; correct?: string;
  student: string; right: boolean; err: string; manual?: boolean; ts?: Date;
};

/** Stores a row directly as it is stored today (without routing through a removed answer/help recorder). */
export const seedAttempt = (db: Db, opts: SeedOpts) => {
  const ts = opts.ts ?? new Date();
  const a = toAttempt({
    source: 'homework', subject: 'english', skill: '拍照读题',
    question: opts.question ?? sentence, student: opts.student,
    correct: opts.correct ?? 'cousin', right: opts.right, err: opts.err,
  }, ts, opts.id);
  saveAttempts(db, [a]);
  if (opts.manual) markReview(db, opts.id, ts.getTime());
  if (opts.lessonId) {
    db.prepare('INSERT INTO reading_sessions (id, attempt_id) VALUES (?,?)').run(`reading-${opts.lessonId}-${opts.n ?? 1}`, opts.id);
  }
  return a;
};
