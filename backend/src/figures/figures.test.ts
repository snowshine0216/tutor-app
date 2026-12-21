import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb } from '../store/db';
import { expiresAt, isExpired, STAGING_TTL_MS } from './expiry';
import { inspectImage, MAX_BYTES, MAX_SIDE } from './image';
import { FigureError, latestStaged, purgeExpired, resolveBinding, stageFigure } from './store';
import { jpeg, png } from './test-images';

describe('figure.attach: image validation (pure)', () => {
  it('figure.attach: accepts a PNG and a JPEG and reads their decoded dimensions', () => {
    expect(inspectImage(png(1, 40, 24))).toEqual({ ok: true, mime: 'image/png', width: 40, height: 24 });
    expect(inspectImage(jpeg(30, 50))).toEqual({ ok: true, mime: 'image/jpeg', width: 30, height: 50 });
  });
  it('figure.attach: rejects by named code: wrong magic, empty, truncated, too big, bad dimensions', () => {
    const code = (b: Buffer) => { const r = inspectImage(b); return r.ok ? 'ok' : r.code; };
    expect(code(Buffer.from('GIF89a......'))).toBe('figure_type_unsupported');
    expect(code(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('figure_type_unsupported');
    expect(code(Buffer.alloc(0))).toBe('figure_corrupt');
    expect(code(png(1).subarray(0, 40))).toBe('figure_corrupt'); // truncated mid-stream: no IEND
    expect(code(jpeg().subarray(0, 12))).toBe('figure_corrupt');
    expect(code(Buffer.concat([png(1), Buffer.alloc(MAX_BYTES)]))).toBe('figure_too_large');
    expect(code(png(1, MAX_SIDE + 1, 16))).toBe('figure_dimensions');
    expect(code(png(1, 4, 4))).toBe('figure_dimensions');
    expect(code(jpeg(0, 0))).toBe('figure_dimensions');
  });
});

describe('figure.attach: abandoned staging expires (pure clock)', () => {
  it('figure.attach: isExpired flips exactly at the window end', () => {
    expect(expiresAt(1000)).toBe(1000 + STAGING_TTL_MS);
    expect(isExpired(1000, 1000 + STAGING_TTL_MS - 1)).toBe(false);
    expect(isExpired(1000, 1000 + STAGING_TTL_MS)).toBe(true);
  });
  it('figure.attach: an unlinked crop is refused and purged after the window; a linked one is kept', () => {
    const db = openDb(':memory:');
    const dir = mkdtempSync(join(tmpdir(), 'tutor-test-fig-'));
    const t0 = new Date('2026-12-21T10:00:00Z');
    const later = new Date(t0.getTime() + STAGING_TTL_MS + 1);
    const abandoned = stageFigure(db, dir, { scope: 's', n: 1, part: '', bytes: png(1), mime: 'image/png' }, t0);
    const kept = stageFigure(db, dir, { scope: 's', n: 2, part: '', bytes: png(2), mime: 'image/png' }, t0);
    db.prepare("INSERT INTO attempts (id,ts,day,source,subject,skill,question,student,correct,is_right,err) VALUES ('a',1,'d','homework','math','k','q','s','c',0,'')").run();
    db.prepare("INSERT INTO attempt_figures (attempt_id,figure_id,scope,n,part,hash) VALUES ('a',?,'s',2,'',?)").run(kept.id, kept.hash);
    expect(() => resolveBinding(db, 's', { ref: abandoned.id, n: 1, part: '' }, later)).toThrow(FigureError);
    expect(latestStaged(db, { scope: 's', n: 1, part: '' }, later)).toBeUndefined();
    expect(resolveBinding(db, 's', { ref: kept.id, n: 2, part: '' }, later).figure?.id).toBe(kept.id);
    expect(purgeExpired(db, dir, later)).toBe(1);
    expect(readdirSync(join(dir, 'figures'))).toEqual([`${kept.id}.png`]);
    expect(existsSync(join(dir, 'figures', `${abandoned.id}.png`))).toBe(false);
  });
  it('figure.attach: staging refuses a declared type that the bytes do not match', () => {
    const db = openDb(':memory:');
    const dir = mkdtempSync(join(tmpdir(), 'tutor-test-fig-'));
    const stage = () => stageFigure(db, dir, { scope: 's', n: 1, part: '', bytes: png(1), mime: 'image/jpeg' }, new Date());
    expect(stage).toThrow(expect.objectContaining({ code: 'figure_mime_mismatch' }));
    expect(existsSync(join(dir, 'figures'))).toBe(false);
  });
});
