// SQLite metadata store for diary photos & videos with atomic BEGIN IMMEDIATE quota checks.
import { randomUUID } from 'node:crypto';
import {
  DIARY_MEDIA_PENDING_TTL_MS,
  DIARY_MEDIA_PRESIGN_PUT_SEC,
  diaryMediaExt,
  type DiaryMediaKind,
} from '@tutor/shared';
import type { Db } from '../store/db';

type DiaryMediaStatus = 'pending' | 'ready' | 'deleting' | 'cancelled';

export type DiaryMediaRow = {
  id: string;
  day: string;
  kind: DiaryMediaKind;
  status: DiaryMediaStatus;
  mime: string;
  object_key: string;
  thumb_key: string | null;
  bytes: number;
  duration_sec: number | null;
  created: number;
};

type ReserveSlotInput = {
  day: string;
  kind: DiaryMediaKind;
  mime: string;
  bytes: number;
  durationSec?: number | null;
  hasThumb: boolean;
  max: number;
  now?: number;
};

type ReserveSlotResult =
  | { ok: true; row: DiaryMediaRow }
  | { ok: false; code: 'limit_reached'; kind: DiaryMediaKind; max: number };

const SELECT_COLS = 'id, day, kind, status, mime, object_key, thumb_key, bytes, duration_sec, created';

const inTx = <T>(db: Db, fn: () => T): T => {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
};

export const countUsedSlots = (db: Db, day: string, kind: DiaryMediaKind, now = Date.now()): number => {
  const cutoff = now - DIARY_MEDIA_PENDING_TTL_MS;
  const row = db.prepare(
    `SELECT COUNT(*) AS n FROM diary_media
     WHERE day = ? AND kind = ? AND (status = 'ready' OR (status = 'pending' AND created > ?))`,
  ).get(day, kind, cutoff) as { n: number };
  return Number(row.n);
};

export const listReadyForDay = (db: Db, day: string): DiaryMediaRow[] =>
  db.prepare(
    `SELECT ${SELECT_COLS} FROM diary_media
     WHERE day = ? AND status = 'ready' ORDER BY created ASC, id ASC`,
  ).all(day) as DiaryMediaRow[];

export const getMediaRow = (db: Db, day: string, id: string): DiaryMediaRow | undefined =>
  db.prepare(`SELECT ${SELECT_COLS} FROM diary_media WHERE day = ? AND id = ?`).get(day, id) as DiaryMediaRow | undefined;

const insertPending = (db: Db, input: ReserveSlotInput, ext: string, now: number): DiaryMediaRow => {
  const id = randomUUID();
  const objectKey = `diary/${input.day}/${id}.${ext}`;
  const thumbKey = input.hasThumb ? `diary/${input.day}/${id}-thumb.jpg` : null;
  const durationSec = input.kind === 'video' ? (input.durationSec ?? null) : null;
  db.prepare(
    `INSERT INTO diary_media (id, day, kind, status, mime, object_key, thumb_key, bytes, duration_sec, created)
     VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`,
  ).run(id, input.day, input.kind, input.mime, objectKey, thumbKey, input.bytes, durationSec, now);
  return {
    id, day: input.day, kind: input.kind, status: 'pending', mime: input.mime,
    object_key: objectKey, thumb_key: thumbKey, bytes: input.bytes, duration_sec: durationSec, created: now,
  };
};

export const reserveSlot = (db: Db, input: ReserveSlotInput): ReserveSlotResult => {
  const now = input.now ?? Date.now();
  const ext = diaryMediaExt(input.kind, input.mime);
  if (!ext) throw new Error(`Unsupported diary media mime: ${input.mime}`);
  return inTx(db, () => {
    if (input.max <= 0 || countUsedSlots(db, input.day, input.kind, now) >= input.max) {
      return { ok: false, code: 'limit_reached', kind: input.kind, max: input.max };
    }
    return { ok: true, row: insertPending(db, input, ext, now) };
  });
};

export const commitSlot = (db: Db, day: string, id: string, now = Date.now()): DiaryMediaRow | undefined =>
  inTx(db, () => {
    const cutoff = now - DIARY_MEDIA_PENDING_TTL_MS;
    const info = db.prepare(
      `UPDATE diary_media SET status = 'ready'
       WHERE day = ? AND id = ? AND status = 'pending' AND created > ?`,
    ).run(day, id, cutoff);
    if (Number(info.changes) !== 1) return undefined;
    return getMediaRow(db, day, id);
  });

export const markDeleting = (db: Db, day: string, ids: readonly string[]): DiaryMediaRow[] => {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  return inTx(db, () => {
    const marks = unique.map(() => '?').join(', ');
    const rows = db.prepare(
      `SELECT ${SELECT_COLS} FROM diary_media
       WHERE day = ? AND id IN (${marks}) AND status IN ('pending', 'ready')`,
    ).all(day, ...unique) as DiaryMediaRow[];
    if (rows.length > 0) {
      db.prepare(
        `UPDATE diary_media SET status = CASE WHEN status = 'pending' THEN 'cancelled' ELSE 'deleting' END
         WHERE day = ? AND id IN (${marks}) AND status IN ('pending', 'ready')`,
      ).run(day, ...unique);
    }
    return rows.map((r) => ({ ...r, status: r.status === 'pending' ? 'cancelled' : 'deleting' }));
  });
};

export const listPendingCleanup = (db: Db, now = Date.now(), limit = 50): DiaryMediaRow[] => {
  const pendingCutoff = now - DIARY_MEDIA_PENDING_TTL_MS;
  const cancelCutoff = now - DIARY_MEDIA_PRESIGN_PUT_SEC * 1000;
  return db.prepare(
    `SELECT ${SELECT_COLS} FROM diary_media
     WHERE status = 'deleting' OR (status = 'cancelled' AND created <= ?) OR (status = 'pending' AND created <= ?)
     ORDER BY created ASC LIMIT ?`,
  ).all(cancelCutoff, pendingCutoff, limit) as DiaryMediaRow[];
};

export const finalizeDeleted = (db: Db, id: string, now = Date.now()): void => {
  const pendingCutoff = now - DIARY_MEDIA_PENDING_TTL_MS;
  const cancelCutoff = now - DIARY_MEDIA_PRESIGN_PUT_SEC * 1000;
  db.prepare(
    `DELETE FROM diary_media WHERE id = ?
     AND (status = 'deleting' OR (status = 'cancelled' AND created <= ?) OR (status = 'pending' AND created <= ?))`,
  ).run(id, cancelCutoff, pendingCutoff);
};
