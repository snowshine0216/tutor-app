// Grading cache: identical photo + subject + model + effort + prompt → reuse the parsed reply (no model call).
import { createHash } from 'node:crypto';
import type { Db } from '../store/db';
import type { GradeReply } from './parse';

export type GradeCache = {
  get: (key: string) => GradeReply | null;
  put: (key: string, reply: GradeReply, meta: { model: string; effort: string; ts: number }) => void;
  stats: () => { entries: number; hits: number; bytes: number };
  clear: () => number;
};

export const cacheKey = (k: { image: string; subject: string; model: string; effort: string; prompt: string }): string =>
  createHash('sha256').update(JSON.stringify([k.image, k.subject, k.model, k.effort, k.prompt])).digest('hex');

export const makeGradeCache = (db: Db): GradeCache => ({
  get: (key) => {
    const row = db.prepare('SELECT reply_json FROM grade_cache WHERE key = ?').get(key) as { reply_json: string } | undefined;
    if (!row) return null;
    db.prepare('UPDATE grade_cache SET hits = hits + 1 WHERE key = ?').run(key);
    return JSON.parse(row.reply_json) as GradeReply;
  },
  put: (key, reply, meta) => {
    db.prepare(`INSERT INTO grade_cache (key, ts, model, effort, reply_json) VALUES (?,?,?,?,?)
      ON CONFLICT(key) DO UPDATE SET ts = excluded.ts, reply_json = excluded.reply_json`)
      .run(key, meta.ts, meta.model, meta.effort, JSON.stringify(reply));
  },
  stats: () => {
    const r = db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(hits), 0) AS h, COALESCE(SUM(LENGTH(reply_json)), 0) AS b FROM grade_cache')
      .get() as { n: number; h: number; b: number };
    return { entries: Number(r.n), hits: Number(r.h), bytes: Number(r.b) };
  },
  clear: () => Number(db.prepare('DELETE FROM grade_cache').run().changes),
});
