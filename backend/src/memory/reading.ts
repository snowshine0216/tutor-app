import { answerIn, judgeReading } from '@tutor/shared';
import { questionAt, type KeyedLesson } from '../brain/reading';
import type { Db } from '../store/db';
import { saveAttempts, toAttempt } from './attempts';
import { needsHelp } from '../brain/reading-intent';

// A reading difficulty stays in review even if she succeeds with help. Only fill an unanswered row once.
export const recordReading = (db: Db, lesson: KeyedLesson, n: number | undefined, said?: string, checked = false) => {
  const q = questionAt(lesson, n);
  const help = said === undefined || needsHelp(said);
  const answer = !said || help ? null : answerIn(q, said) ?? (checked ? said : null);
  const verdict = answer ? judgeReading(q, answer) : null;
  if (!help && !verdict) return;
  const id = `reading-${lesson.id}-${q.n}`;
  if (verdict) {
    const filled = db.prepare("UPDATE attempts SET student=?, is_right=?, err=? WHERE id=? AND student=''")
      .run(verdict.answer, verdict.right ? 1 : 0, verdict.right ? 'help' : 'wrong', id);
    if (filled.changes || verdict.right) return;
  }
  if (db.prepare('SELECT 1 FROM attempts WHERE id=?').get(id)) return;
  saveAttempts(db, [toAttempt({
    source: 'homework', subject: lesson.subject, skill: '拍照读题', question: q.sentence,
    student: verdict?.answer ?? '', correct: q.answer, right: false, err: verdict ? 'wrong' : 'blank',
  }, new Date(), id)]);
};
