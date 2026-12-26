import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { evalExpr, normCmp, SUBJECTS, truthOf } from '@tutor/shared';
import type { ServerDeps } from '../figures/feature';
import { editReview } from '../memory/attempts';
import { dropAttemptPhotos } from '../photos/cleanup';
import { removePhotosSafe } from '../photos/store';

const calendarDay = z.iso.date();
const edit = z.object({
  subject: z.enum(SUBJECTS), skill: z.string().trim().min(1).max(80), question: z.string().trim().min(1).max(600),
  student: z.string().max(200), correct: z.string().max(200), right: z.boolean(), err: z.string().max(20).default(''), day: calendarDay,
});
const calculatorConflict = (value: z.infer<typeof edit>) => {
  if (value.subject !== 'math') return false;
  const sides = value.question.split(/[○◯〇]/);
  const comparison = sides.length === 2 && truthOf({ kind: 'compare', left: sides[0], right: sides[1] });
  if (comparison) return normCmp(value.correct) !== comparison || value.right !== (normCmp(value.student) === comparison);
  const truth = evalExpr(value.question.replace(/\s*[=＝]\s*[?？_□]*\s*$/, ''));
  return truth !== null && (evalExpr(value.correct) !== truth || value.right !== (evalExpr(value.student) === truth));
};

const removeFilesSafe = (remove: () => void, warn: (f: object, m: string) => void) => {
  try { remove(); } catch (error) { warn({ err: (error as Error).message }, 'remove figure files failed'); }
};

// Soft-delete in one transaction: photo lines and crops go with the row, orphan files go after COMMIT.
const commitDelete = ({ db, figures }: ServerDeps, targets: string[]) => {
  db.exec('BEGIN');
  try {
    const remove = db.prepare('INSERT INTO deleted_attempts(id) VALUES(?)');
    targets.forEach(id => remove.run(id));
    const photoFiles = dropAttemptPhotos(db, figures, targets);
    const files = figures.revoke(db, targets);
    db.exec('COMMIT');
    return { photoFiles, files };
  } catch (error) { db.exec('ROLLBACK'); throw error; }
};

const deleteAttempts = (deps: ServerDeps, targets: string[], warn: (f: object, m: string) => void) => {
  const { photoFiles, files } = commitDelete(deps, targets);
  removePhotosSafe(deps.config.dataDir, photoFiles, warn);
  removeFilesSafe(() => deps.figures.removeFiles(deps.config.dataDir, files), warn);
};

type Active = ReturnType<ServerDeps['db']['prepare']>;
const saveEdit = (db: ServerDeps['db'], previous: NonNullable<ReturnType<Active['get']>>, value: z.infer<typeof edit>) => {
  db.exec('BEGIN');
  try {
    const err = value.right ? '' : value.err;
    db.prepare('INSERT OR IGNORE INTO attempt_originals(id,question,subject) VALUES(?,?,?)').run(previous.id, previous.question, previous.subject);
    db.prepare(`UPDATE attempts SET subject=?,skill=?,question=?,student=?,correct=?,is_right=?,err=?,day=? WHERE id=?`)
      .run(value.subject, value.skill, value.question, value.student, value.correct, Number(value.right), err, value.day, previous.id);
    editReview(db, String(previous.id), err, Date.now());
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
};

export const attemptManagementRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  const { db } = deps;
  const active = db.prepare('SELECT id,question,subject FROM attempts WHERE id=? AND NOT EXISTS(SELECT 1 FROM deleted_attempts WHERE id=attempts.id)');
  app.patch<{ Params: { id: string } }>('/api/attempts/:id', async (req, reply) => {
    const parsed = edit.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ code: 'bad_request' });
    const previous = active.get(req.params.id);
    if (!previous) return reply.code(404).send({ code: 'not_found' });
    const value = parsed.data;
    if (calculatorConflict(value)) {
      return reply.code(400).send({ code: 'calculator_conflict', message: '答案或对错状态与计算器不一致，请检查。' });
    }
    saveEdit(db, previous, value);
    return { saved: 1 };
  });
  deletionRoute(app, deps, active);
};

const deletionRoute = (app: FastifyInstance, deps: ServerDeps, active: Active) => {
  app.post('/api/attempts/delete', async (req, reply) => {
    const parsed = z.object({ ids: z.array(z.string().min(1).max(100)).min(1).max(1000) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ code: 'bad_request' });
    const targets = [...new Set(parsed.data.ids)];
    if (targets.some(id => !active.get(id))) return reply.code(404).send({ code: 'not_found' });
    deleteAttempts(deps, targets, (f, m) => req.log.warn(f, m));
    return { deleted: targets.length };
  });
};
