// Best-effort cleanup sweeper for expired pending diary media uploads and queued deletions.
import { DIARY_MEDIA_PRESIGN_PUT_SEC } from '@tutor/shared';
import type { Db } from '../store/db';
import type { R2Client } from './r2-client';
import { finalizeDeleted, listPendingCleanup, type DiaryMediaRow } from './media-store';

type SweepWarn = (fields: Record<string, unknown>, msg: string) => void;

export const deleteRowObjects = async (
  db: Db,
  r2: R2Client,
  row: DiaryMediaRow,
  opts: { now?: number; logWarn?: SweepWarn } = {},
): Promise<boolean> => {
  const now = opts.now ?? Date.now();
  const keys = row.thumb_key ? [row.object_key, row.thumb_key] : [row.object_key];
  try {
    for (const key of keys) {
      const res = await r2.deleteObject(key);
      if (!res.ok) return false;
    }
    if (row.status === 'cancelled' && now <= row.created + DIARY_MEDIA_PRESIGN_PUT_SEC * 1000) return false;
    finalizeDeleted(db, row.id, now);
    return true;
  } catch (err) {
    opts.logWarn?.({ id: row.id, code: err instanceof Error ? err.name : 'error' }, 'diary media delete deferred');
    return false;
  }
};

export const sweepDiaryMedia = async (
  db: Db,
  r2: R2Client,
  opts: { now?: () => number; limit?: number; logWarn?: SweepWarn } = {},
): Promise<number> => {
  const now = (opts.now ?? Date.now)();
  const rows = listPendingCleanup(db, now, opts.limit ?? 50);
  let removed = 0;
  for (const row of rows) {
    if (await deleteRowObjects(db, r2, row, { now, logWarn: opts.logWarn })) removed += 1;
  }
  return removed;
};

export const startDiaryMediaSweep = (
  db: Db,
  r2: R2Client,
  opts: { intervalMs?: number; now?: () => number; logWarn?: SweepWarn } = {},
): (() => void) => {
  const intervalMs = opts.intervalMs ?? 60_000;
  let running = false;
  let stopped = false;
  const tick = () => {
    if (running || stopped) return;
    running = true;
    void sweepDiaryMedia(db, r2, opts).finally(() => { running = false; });
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
};
