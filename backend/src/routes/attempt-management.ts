import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SUBJECTS } from '@tutor/shared';
import type { ServerDeps } from '../figures/feature';
import { editReview } from '../memory/attempts';
import { calculatorConflict, type AddedKind } from '../memory/calculator';
import { setLink } from '../memory/links';
import { dropAttemptPhotos } from '../photos/cleanup';
import { removePhotosSafe } from '../photos/store';

const calendarDay = z.iso.date();
const edit = z.object({
  subject: z.enum(SUBJECTS), skill: z.string().trim().min(1).max(80), question: z.string().trim().min(1).max(600),
  student: z.string().max(200), correct: z.string().max(200), right: z.boolean(), err: z.string().max(20).default(''), day: calendarDay,
  kind: z.enum(['wrong', 'right', 'saved']).optional(),
  topics: z.array(z.number().int().positive()).max(10).optional(),
});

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
type ActiveRow = { id: string; question: string; subject: string; added_kind: AddedKind | null };
type ResolvedEdit = { right: boolean; err: string; student: string; nextKind?: AddedKind; checkKind?: AddedKind };

const resolveEdit = (previous: ActiveRow, value: z.infer<typeof edit>): ResolvedEdit => {
  const isOwn = previous.added_kind !== null;
  if (isOwn && value.kind) {
    return {
      right: value.kind === 'right',
      err: value.kind === 'wrong' ? value.err : '',
      student: value.kind === 'saved' ? '' : value.student,
      nextKind: value.kind,
      checkKind: value.kind,
    };
  }
  if (previous.added_kind === 'saved') {
    return { right: false, err: '', student: '', nextKind: 'saved', checkKind: 'saved' };
  }
  const nextKind = previous.added_kind !== null ? (value.right ? 'right' : 'wrong') : undefined;
  return { right: value.right, err: value.right ? '' : value.err, student: value.student, ...(nextKind ? { nextKind } : {}) };
};

const resolveTopicSkill = (db: ServerDeps['db'], subject: string, topicIds: readonly number[]): string | null => {
  const unique = [...new Set(topicIds)];
  if (!unique.length) return '未分类';
  const find = db.prepare('SELECT topic FROM knowledge_details WHERE id = ? AND subject = ?');
  const titles = unique.map((id) => (find.get(id, subject) as { topic: string } | undefined)?.topic);
  if (titles.some((t) => t === undefined)) return null;
  return (titles[0] ?? '').slice(0, 80) || '未分类';
};

const syncTopics = (db: ServerDeps['db'], attemptId: string, topicIds: readonly number[]): boolean => {
  const unique = [...new Set(topicIds)];
  db.prepare('DELETE FROM knowledge_links WHERE attemptId = ?').run(attemptId);
  return unique.every((topicId) => setLink(db, attemptId, topicId, true));
};

const saveEdit = (db: ServerDeps['db'], previous: ActiveRow, value: z.infer<typeof edit>, resolved: ResolvedEdit): boolean => {
  db.exec('BEGIN');
  try {
    const skill = value.topics !== undefined ? resolveTopicSkill(db, value.subject, value.topics) : value.skill;
    if (skill === null) { db.exec('ROLLBACK'); return false; }
    db.prepare('INSERT OR IGNORE INTO attempt_originals(id,question,subject) VALUES(?,?,?)').run(previous.id, previous.question, previous.subject);
    db.prepare(`UPDATE attempts SET subject=?,skill=?,question=?,student=?,correct=?,is_right=?,err=?,day=? WHERE id=?`)
      .run(value.subject, skill, value.question, resolved.student, value.correct, Number(resolved.right), resolved.err, value.day, previous.id);
    if (value.topics !== undefined && !syncTopics(db, previous.id, value.topics)) { db.exec('ROLLBACK'); return false; }
    if (resolved.nextKind) db.prepare('UPDATE added_questions SET kind=? WHERE attempt_id=?').run(resolved.nextKind, previous.id);
    editReview(db, String(previous.id), resolved.err, Date.now());
    db.exec('COMMIT');
    return true;
  } catch (error) { db.exec('ROLLBACK'); throw error; }
};

const patchHandler = (db: ServerDeps['db'], active: Active) =>
  async (req: { params: { id: string }; body: unknown }, reply: { code: (s: number) => { send: (b: object) => unknown } }) => {
    const parsed = edit.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ code: 'bad_request' });
    const previous = active.get(req.params.id) as ActiveRow | undefined;
    if (!previous) return reply.code(404).send({ code: 'not_found' });
    const value = parsed.data;
    if ((value.kind !== undefined || value.topics !== undefined) && previous.added_kind === null) {
      return reply.code(400).send({ code: 'bad_request', message: '只有自己添加的题目可以修改类型。' });
    }
    const resolved = resolveEdit(previous, value);
    if (calculatorConflict({ ...value, student: resolved.student, right: resolved.right }, resolved.checkKind)) {
      return reply.code(400).send({ code: 'calculator_conflict', message: '答案或对错状态与计算器不一致，请检查。' });
    }
    if (!saveEdit(db, previous, value, resolved)) {
      return reply.code(400).send({ code: 'bad_topic', message: '知识点不存在或不属于该科目。' });
    }
    return { saved: 1 };
  };

export const attemptManagementRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  const active = deps.db.prepare(`SELECT a.id, a.question, a.subject, aq.kind AS added_kind
    FROM attempts a LEFT JOIN added_questions aq ON aq.attempt_id = a.id
    WHERE a.id=? AND NOT EXISTS(SELECT 1 FROM deleted_attempts WHERE id=a.id)`);
  app.patch<{ Params: { id: string } }>('/api/attempts/:id', patchHandler(deps.db, active));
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
