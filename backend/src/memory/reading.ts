import { answerIn, judgeReading } from '@tutor/shared';
import { questionAt, type KeyedLesson } from '../brain/reading';
import type { Db } from '../store/db';
import { listAttempts, localDay, saveAttempts, toAttempt } from './attempts';
import { sameQuestion } from './question';
import { needsHelp } from '../brain/reading-intent';

export type ReadingMistakeEvent = {
  saved: true;
  updated: boolean;
  failCount: number;
  n: number;
  question: string;
};

// A reading difficulty stays in review even if she succeeds with help. Only fill an unanswered row once (R77).
// When the same question already exists as a wrong attempt from an earlier session, refresh its date and increment fail_count.
export const recordReading = (
  db: Db,
  lesson: KeyedLesson,
  n: number | undefined,
  said?: string,
  checked = false,
  now = new Date(),
  sessionSeen?: Map<number, string>,
): ReadingMistakeEvent | null => {
  const q = questionAt(lesson, n);
  const help = said === undefined || needsHelp(said);
  const answer = !said || help ? null : answerIn(q, said) ?? (checked ? said : null);
  const verdict = answer ? judgeReading(q, answer) : null;
  if (!help && !verdict) return null;

  const sessionId = sessionSeen?.get(q.n) ?? `reading-${lesson.id}-${q.n}`;
  const existingSessionRow = db.prepare(`SELECT a.id, a.student, a.is_right, COALESCE(st.fail_count, 1) AS fail_count
    FROM attempts a LEFT JOIN attempt_stats st ON st.id=a.id WHERE a.id=?`).get(sessionId) as
    | { id: string; student: string; is_right: number; fail_count: number }
    | undefined;

  if (existingSessionRow) {
    const count = Math.max(1, Number(existingSessionRow.fail_count ?? 1));
    if (said === undefined) {
      // Explicit click on 记为待复习题 must ensure the question shows in Dashboard 错题库 (is_right = 0).
      if (existingSessionRow.is_right === 1) {
        db.prepare('UPDATE attempts SET is_right=0, err=?, ts=?, day=? WHERE id=?')
          .run('review', now.getTime(), localDay(now), existingSessionRow.id);
      }
      return { saved: true, updated: true, failCount: count, n: q.n, question: q.sentence };
    }
    if (verdict && existingSessionRow.student === '') {
      db.prepare("UPDATE attempts SET student=?, is_right=?, err=? WHERE id=? AND student=''")
        .run(verdict.answer, verdict.right ? 1 : 0, verdict.right ? 'help' : 'wrong', existingSessionRow.id);
      if (!verdict.right) {
        return { saved: true, updated: true, failCount: count, n: q.n, question: q.sentence };
      }
    }
    return null;
  }

  if (verdict?.right) return null;

  // Check if an identical wrong question already exists in DB (from an earlier session/photo): refresh its date and increment fail_count.
  const prior = listAttempts(db).find(
    (a) => !a.deleted && !a.right && a.subject === lesson.subject && sameQuestion(a.originalQuestion ?? a.question, q.sentence),
  );
  if (prior) {
    const nextCount = (prior.failCount ?? 1) + 1;
    const ts = now.getTime();
    const day = localDay(now);
    const nextStudent = prior.student || (verdict?.answer ?? '');
    const nextErr = prior.student ? prior.err : (verdict ? 'wrong' : prior.err || 'blank');
    db.prepare('UPDATE attempts SET ts=?, day=?, student=?, err=? WHERE id=?')
      .run(ts, day, nextStudent, nextErr, prior.id);
    db.prepare(`INSERT INTO attempt_stats (id, fail_count) VALUES (?,?)
      ON CONFLICT(id) DO UPDATE SET fail_count=excluded.fail_count`).run(prior.id, nextCount);
    sessionSeen?.set(q.n, prior.id);
    return { saved: true, updated: true, failCount: nextCount, n: q.n, question: q.sentence };
  }

  const id = `reading-${lesson.id}-${q.n}`;
  saveAttempts(db, [toAttempt({
    source: 'homework', subject: lesson.subject, skill: '拍照读题', question: q.sentence,
    student: verdict?.answer ?? '', correct: q.answer, right: false, err: verdict ? 'wrong' : 'blank',
  }, now, id)]);
  sessionSeen?.set(q.n, id);
  return { saved: true, updated: false, failCount: 1, n: q.n, question: q.sentence };
};
