import { matchingKnowledgeTerms, type Entry, type Knowledge } from '@tutor/shared';
import type { Db } from '../store/db';

const joined = 'knowledge k JOIN knowledge_details d USING(subject,topic)';
const columns = 'k.*, d.id, d.learnedOn, d.pitfalls, d.term';
const order = 'ORDER BY learnedOn DESC, updated DESC, id DESC';
export const listKnowledge = (db: Db) =>
  db.prepare(`SELECT ${columns} FROM ${joined} ${order}`).all() as Entry[];

type Filters = Partial<Pick<Entry, 'subject' | 'state' | 'learnedOn' | 'id' | 'term'>> & { q?: string; page: number };

const knowledgeWhere = (filters: Filters) => {
  const { q, id, subject, state, learnedOn, term } = filters;
  const fields = { 'k.subject': subject, 'k.state': state, learnedOn, id };
  const pairs = Object.entries(fields).filter(([, v]) => v !== undefined);
  const clauses = pairs.map(([key]) => key + '=?');
  const params: Array<string | number> = pairs.map(([, v]) => v!);
  if (term) {
    const allowed = matchingKnowledgeTerms(term);
    clauses.push(`d.term IN (${allowed.map(() => '?').join(',')})`);
    params.push(...allowed);
  }
  if (q) {
    clauses.push("instr(lower(k.topic || char(10) || note || char(10) || pitfalls),lower(?))>0");
    params.push(q);
  }
  return { from: `FROM ${joined}` + (clauses.length ? ' WHERE ' + clauses.join(' AND ') : ''), params };
};

export const knowledgePage = (db: Db, filters: Filters) => {
  const size = 20;
  const { from, params } = knowledgeWhere(filters);
  const total = Number(db.prepare('SELECT count(*) AS n ' + from).get(...params)?.n);
  const entries = db.prepare(`SELECT ${columns} ${from} ${order} LIMIT ? OFFSET ?`).all(...params, size, (filters.page - 1) * size) as Entry[];
  return { entries, page: filters.page, size, total };
};

export const saveKnowledge = (db: Db, k: Knowledge, suggested: boolean, now: number) => {
  const existing = db.prepare('SELECT id FROM knowledge_details WHERE subject=? AND topic=?').get(k.subject, k.topic);
  if (k.id && existing && existing.id !== k.id) return 'duplicate';
  db.exec('BEGIN IMMEDIATE');
  try {
    if (k.id) {
      const result = db.prepare(`UPDATE knowledge SET subject=?,topic=?,state=?,note=?,updated=?
        WHERE (subject,topic)=(SELECT subject,topic FROM knowledge_details WHERE id=?)`)
        .run(k.subject, k.topic, k.state, k.note, now, k.id);
      if (!result.changes) { db.exec('ROLLBACK'); return 'missing'; }
    } else {
      db.prepare(`INSERT INTO knowledge(subject,topic,state,note,updated) VALUES(?,?,?,?,?)
        ON CONFLICT(subject,topic) DO UPDATE SET state=excluded.state, note=excluded.note, updated=excluded.updated
        WHERE ? = 0`).run(k.subject, k.topic, k.state, k.note, now, Number(suggested));
    }
    if (!suggested || !existing) db.prepare(`UPDATE knowledge_details SET learnedOn=coalesce(?,learnedOn), pitfalls=coalesce(?,pitfalls), term=coalesce(?,term)
      WHERE subject=? AND topic=?`).run(k.learnedOn ?? null, k.pitfalls ?? null, k.term ?? null, k.subject, k.topic);
    const saved = db.prepare(`SELECT ${columns} FROM ${joined} WHERE k.subject=? AND k.topic=?`).get(k.subject, k.topic) as Entry;
    db.exec('COMMIT');
    return saved;
  } catch (error) { db.exec('ROLLBACK'); throw error; }
};
