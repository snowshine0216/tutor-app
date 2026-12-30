import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SUBJECTS } from '@tutor/shared';
import type { ServerDeps } from '../figures/feature';
import { localDay, markReview, saveAttempts } from '../memory/attempts';
import { calculatorConflict, type AddedKind } from '../memory/calculator';
import { setLink } from '../memory/links';
import { attachPhotos } from '../photos/read';
import type { Db } from '../store/db';

const addedBody = z.object({
  id: z.uuid(),
  kind: z.enum(['wrong', 'right', 'saved']),
  subject: z.enum(SUBJECTS),
  day: z.iso.date(),
  question: z.string().trim().min(1).max(600),
  student: z.string().max(200),
  correct: z.string().max(200),
  err: z.string().max(20).default(''),
  topics: z.array(z.number().int().positive()).max(10).default([]),
}).strict();

type AddedInput = z.infer<typeof addedBody>;
type Normalized = {
  id: string; kind: AddedKind; subject: AddedInput['subject']; day: string;
  question: string; student: string; correct: string; right: boolean; err: string; topicIds: number[];
};
type CommitResult = { ok: true; body: { id: string; saved: 1; skill: string } } | { ok: false; status: 400 | 409; code: string; message: string };

const normalize = (data: AddedInput): Normalized => ({
  id: data.id,
  kind: data.kind,
  subject: data.subject,
  day: data.day,
  question: data.question,
  student: data.kind === 'saved' ? '' : data.student,
  correct: data.correct,
  right: data.kind === 'right',
  err: data.kind === 'wrong' ? data.err : '',
  topicIds: [...new Set(data.topics)],
});

const serverTomorrow = (now: Date): string =>
  localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));

const resolveTopics = (db: Db, subject: string, topicIds: readonly number[]): string | null => {
  if (!topicIds.length) return '未分类';
  const find = db.prepare('SELECT topic FROM knowledge_details WHERE id = ? AND subject = ?');
  const titles = topicIds.map((id) => (find.get(id, subject) as { topic: string } | undefined)?.topic);
  if (titles.some((t) => t === undefined)) return null;
  return (titles[0] ?? '').slice(0, 80) || '未分类';
};

type ExistingRow = {
  subject: string; day: string; question: string; student: string; correct: string;
  is_right: number; err: string; skill: string; kind: string | null; deleted: number;
};

const matchesExisting = (db: Db, existing: ExistingRow, item: Normalized): boolean => {
  if (!existing.kind || existing.deleted === 1) return false;
  const sameText = existing.kind === item.kind && existing.subject === item.subject && existing.day === item.day
    && existing.question === item.question && existing.student === item.student && existing.correct === item.correct
    && Number(existing.is_right) === Number(item.right) && existing.err === item.err;
  if (!sameText) return false;
  const linked = (db.prepare('SELECT knowledgeId FROM knowledge_links WHERE attemptId = ? AND linked = 1 ORDER BY knowledgeId').all(item.id) as { knowledgeId: number }[])
    .map((r) => r.knowledgeId);
  const expected = [...item.topicIds].sort((a, b) => a - b);
  return linked.length === expected.length && linked.every((id, i) => id === expected[i]);
};

const existingRowOf = (db: Db, id: string): ExistingRow | undefined =>
  db.prepare(`SELECT a.subject, a.day, a.question, a.student, a.correct, a.is_right, a.err, a.skill,
    aq.kind, EXISTS(SELECT 1 FROM deleted_attempts d WHERE d.id = a.id) AS deleted
    FROM attempts a LEFT JOIN added_questions aq ON aq.attempt_id = a.id WHERE a.id = ?`).get(id) as ExistingRow | undefined;

const insertAdded = (db: Db, item: Normalized, skill: string, ts: number): boolean => {
  saveAttempts(db, [{
    id: item.id, ts, day: item.day, source: 'practice', subject: item.subject, skill,
    question: item.question, student: item.student, correct: item.correct, right: item.right, err: item.err, failCount: 1,
  }]);
  db.prepare('INSERT INTO added_questions(attempt_id, kind, created) VALUES (?,?,?)').run(item.id, item.kind, ts);
  if (!item.topicIds.every((topicId) => setLink(db, item.id, topicId, true))) return false;
  if (item.err === 'review') markReview(db, item.id, ts);
  return true;
};

const resolveExisting = (db: Db, existing: ExistingRow, item: Normalized): CommitResult => {
  db.exec('COMMIT');
  return matchesExisting(db, existing, item)
    ? { ok: true, body: { id: item.id, saved: 1, skill: existing.skill } }
    : { ok: false, status: 409, code: 'conflict', message: '该题目编号已被占用。' };
};

const commitAdded = (db: Db, item: Normalized, now: Date): CommitResult => {
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = existingRowOf(db, item.id);
    if (existing) return resolveExisting(db, existing, item);
    const skill = resolveTopics(db, item.subject, item.topicIds);
    if (skill === null || !insertAdded(db, item, skill, now.getTime())) {
      db.exec('ROLLBACK');
      return { ok: false, status: 400, code: 'bad_topic', message: '知识点不存在或不属于该科目。' };
    }
    db.exec('COMMIT');
    return { ok: true, body: { id: item.id, saved: 1, skill } };
  } catch (error) { db.exec('ROLLBACK'); throw error; }
};

const readAttemptById = (db: Db, id: string) => {
  const row = db.prepare(`SELECT a.id, a.ts, a.day, a.source, a.subject, a.skill, a.question, a.student, a.correct,
    a.is_right, a.err, aq.kind AS added_kind
    FROM attempts a LEFT JOIN added_questions aq ON aq.attempt_id = a.id
    WHERE a.id = ? AND NOT EXISTS(SELECT 1 FROM deleted_attempts d WHERE d.id = a.id)`).get(id) as Record<string, string | number | null> | undefined;
  if (!row) return null;
  const topics = (db.prepare('SELECT knowledgeId FROM knowledge_links WHERE attemptId = ? AND linked = 1 ORDER BY knowledgeId').all(id) as { knowledgeId: number }[]).map((r) => r.knowledgeId);
  return attachPhotos(db, [{
    id: String(row.id), ts: Number(row.ts), day: String(row.day), source: String(row.source),
    ...(row.added_kind == null ? {} : { added: String(row.added_kind) as AddedKind }),
    subject: String(row.subject), skill: String(row.skill), question: String(row.question),
    student: String(row.student), correct: String(row.correct), right: Number(row.is_right) === 1,
    err: String(row.err ?? ''), topics,
  }])[0];
};

const handleAddPost = (deps: ServerDeps) => async (req: { body: unknown }, reply: { code: (s: number) => { send: (b: object) => unknown } }) => {
  const parsed = addedBody.safeParse(req.body);
  if (!parsed.success) return reply.code(400).send({ code: 'bad_request', message: '请检查填写的内容。' });
  const now = new Date();
  if (parsed.data.day > serverTomorrow(now)) return reply.code(400).send({ code: 'bad_day', message: '日期不能晚于明天。' });
  const item = normalize(parsed.data);
  if (calculatorConflict(item, item.kind)) return reply.code(400).send({ code: 'calculator_conflict', message: '答案或对错状态与计算器不一致，请检查。' });
  const result = commitAdded(deps.db, item, now);
  return result.ok ? result.body : reply.code(result.status).send({ code: result.code, message: result.message });
};

export const addedQuestionRoutes = (app: FastifyInstance, deps: ServerDeps) => {
  app.get<{ Params: { id: string } }>('/api/attempts/:id', async (req, reply) => {
    const found = readAttemptById(deps.db, req.params.id);
    if (!found) return reply.code(404).send({ code: 'not_found' });
    return found;
  });
  app.post('/api/attempts/added', handleAddPost(deps));
};
