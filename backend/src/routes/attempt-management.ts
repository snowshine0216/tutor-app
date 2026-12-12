import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { evalExpr, SUBJECTS } from '@tutor/shared';
import type { AppDeps } from '../deps';
import { listAttempts } from '../memory/attempts';

const calendarDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(day => {
  const date = new Date(`${day}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
});
const edit = z.object({
  subject: z.enum(SUBJECTS), skill: z.string().trim().min(1).max(80), question: z.string().trim().min(1).max(600),
  student: z.string().max(200), correct: z.string().max(200), right: z.boolean(), err: z.string().max(20).default(''), day: calendarDay,
});
const arithmetic = (question: string) => evalExpr(question.replace(/\s*[=＝]\s*[?？_□]*\s*$/, ''));

export const attemptManagementRoutes = (app: FastifyInstance, { db }: AppDeps) => {
  app.patch<{ Params: { id: string } }>('/api/attempts/:id', async (req, reply) => {
    const parsed = edit.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ code: 'bad_request' });
    const all = listAttempts(db, 1000000), previous = all.find(a => a.id === req.params.id && !a.deleted);
    if (!previous) return reply.code(404).send({ code: 'not_found' });
    const value = parsed.data, truth = value.subject === 'math' ? arithmetic(value.question) : null;
    if (truth !== null && (evalExpr(value.correct) !== truth || value.right !== (evalExpr(value.student) === truth))) {
      return reply.code(400).send({ code: 'calculator_conflict', message: '答案或对错状态与计算器不一致，请检查。' });
    }
    db.exec('BEGIN');
    try {
      db.prepare('INSERT OR IGNORE INTO attempt_originals(id,question,subject) VALUES(?,?,?)').run(previous.id, previous.question, previous.subject);
      db.prepare(`UPDATE attempts SET subject=?,skill=?,question=?,student=?,correct=?,is_right=?,err=?,day=? WHERE id=?`)
        .run(value.subject, value.skill, value.question, value.student, value.correct, Number(value.right), value.right ? '' : value.err, value.day, previous.id);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    return { saved: 1 };
  });
  app.post('/api/attempts/delete', async (req, reply) => {
    const parsed = z.object({ ids: z.array(z.string().min(1).max(100)).min(1).max(1000) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ code: 'bad_request' });
    const all = listAttempts(db, 1000000), targets = all.filter(a => !a.deleted && parsed.data.ids.includes(a.id));
    if (new Set(parsed.data.ids).size !== targets.length) return reply.code(404).send({ code: 'not_found' });
    db.exec('BEGIN');
    try {
      targets.forEach(a => db.prepare('INSERT OR IGNORE INTO deleted_attempts(id) VALUES(?)').run(a.id));
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    return { deleted: targets.length };
  });
};
