import { describe, expect, it } from 'vitest';
import { DIARY_MEDIA_PENDING_TTL_MS } from '@tutor/shared';
import { openDb } from '../store/db';
import { MIGRATIONS } from '../store/migrations';
import { commitSlot, countUsedSlots, markDeleting, reserveSlot } from './media-store';

const runRandomStep = (db: ReturnType<typeof openDb>, day: string, liveIds: string[], rand: () => number, now: number) => {
  const kind = rand() < 0.6 ? 'photo' : 'video';
  const op = rand();
  if (op < 0.55) {
    const res = reserveSlot(db, {
      day, kind, mime: kind === 'photo' ? 'image/jpeg' : 'video/mp4', bytes: 10, hasThumb: false,
      durationSec: kind === 'video' ? 10 : null, max: kind === 'photo' ? 10 : 5, now,
    });
    if (res.ok) liveIds.push(res.row.id);
    return;
  }
  if (liveIds.length === 0) return;
  if (op < 0.75) commitSlot(db, day, liveIds[Math.floor(rand() * liveIds.length)], now);
  else markDeleting(db, day, [liveIds.splice(Math.floor(rand() * liveIds.length), 1)[0]]);
};

const assertInvariants = (db: ReturnType<typeof openDb>, day: string, now: number) => {
  const p = countUsedSlots(db, day, 'photo', now);
  const v = countUsedSlots(db, day, 'video', now);
  expect(p >= 0 && p <= 10 && v >= 0 && v <= 5).toBe(true);
};

describe('diary_media migration, quota invariants and rollback safety', () => {
  it('survives rollback to previous schema_version and re-migration without data loss', () => {
    const db = openDb(':memory:');
    const r = reserveSlot(db, { day: '2026-12-30', kind: 'photo', mime: 'image/jpeg', bytes: 100, hasThumb: false, max: 10, now: 1_000 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(commitSlot(db, '2026-12-30', r.row.id, 1_500)?.status).toBe('ready');
    db.prepare('UPDATE schema_version SET version = ?').run(MIGRATIONS.length - 1);
    db.exec(MIGRATIONS[MIGRATIONS.length - 1]);
    db.prepare('UPDATE schema_version SET version = ?').run(MIGRATIONS.length);
    expect(db.prepare('SELECT id, status FROM diary_media').all()).toEqual([{ id: r.row.id, status: 'ready' }]);
    db.close();
  });

  it('maintains atomic quota invariants across randomized reserve/commit/delete/expire sequences', () => {
    const db = openDb(':memory:');
    let seed = 42;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x1_0000_0000; };
    const day = '2026-12-30';
    let now = 10_000_000;
    const liveIds: string[] = [];
    for (let i = 0; i < 200; i += 1) {
      now += Math.floor(rand() * 120_000);
      runRandomStep(db, day, liveIds, rand, now);
      assertInvariants(db, day, now);
    }
    const readyPhotos = (db.prepare("SELECT COUNT(*) as n FROM diary_media WHERE kind='photo' AND status='ready'").get() as { n: number }).n;
    expect(countUsedSlots(db, day, 'photo', now + DIARY_MEDIA_PENDING_TTL_MS + 1)).toBe(readyPhotos);
    db.close();
  });
});
