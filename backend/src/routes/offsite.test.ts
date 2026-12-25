import { describe, expect, it } from 'vitest';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeProvider } from '../brain/fake';
import { offsiteWarning, readOffsiteStatusView } from '../offsite/status';
import type { AppDeps } from '../deps';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-12-25T10:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();

const makeApp = async (offsiteStatus?: string) => {
  const provider = fakeProvider([]);
  const config = testConfig(offsiteStatus ? { TUTOR_OFFSITE_STATUS: offsiteStatus } : {});
  const deps: AppDeps = { config, db: openDb(':memory:'), brainFor: () => ({ provider, effort: 'low' }), pickBrain: (c) => ({ provider, effort: c.effort }) };
  return buildServer(deps, { tracing: { now: () => NOW } });
};

const rec = (sinceMs: number, dbMs: number | null, phMs: number | null, extra?: Record<string, unknown>) =>
  JSON.stringify({
    schema: 1, since: iso(sinceMs),
    database: dbMs === null ? null : { at: iso(dbMs), bytes: 1234 },
    photos: phMs === null ? null : { at: iso(phMs), bytes: 5678 },
    lastError: { kind: 'photos', code: 'upload', at: iso(sinceMs) },
    ...extra,
  });

describe('STATE: offsite warning boundaries', () => {
  it('STATE: handles exact 48h and 8d boundaries and counts null entries from since', () => {
    expect(offsiteWarning({ since: iso(NOW), database: { at: iso(NOW - 48 * HOUR) }, photos: { at: iso(NOW - 8 * DAY) } }, NOW)).toBeNull();
    expect(offsiteWarning({ since: iso(NOW), database: { at: iso(NOW - 48 * HOUR - 1) }, photos: { at: iso(NOW - 8 * DAY) } }, NOW)).toBe('database');
    expect(offsiteWarning({ since: iso(NOW), database: { at: iso(NOW - 48 * HOUR) }, photos: { at: iso(NOW - 8 * DAY - 1) } }, NOW)).toBe('photos');
    expect(offsiteWarning({ since: iso(NOW - 49 * HOUR), database: null, photos: null }, NOW)).toBe('database');
    expect(offsiteWarning({ since: iso(NOW - 9 * DAY), database: null, photos: null }, NOW)).toBe('both');
  });

  it('STATE: treats future timestamps up to 1h as fresh and beyond 1h as stale', () => {
    expect(offsiteWarning({ since: iso(NOW), database: { at: iso(NOW + HOUR) }, photos: { at: iso(NOW + HOUR) } }, NOW)).toBeNull();
    expect(offsiteWarning({ since: iso(NOW), database: { at: iso(NOW + HOUR + 1) }, photos: { at: iso(NOW) } }, NOW)).toBe('database');
    expect(offsiteWarning({ since: iso(NOW), database: { at: iso(NOW) }, photos: { at: iso(NOW + HOUR + 1) } }, NOW)).toBe('photos');
  });
});

describe('STATE: GET /api/offsite/status', () => {
  it('STATE: returns setUp false when unset or missing, and never reads /var/lib', async () => {
    const app = await makeApp();
    expect((await app.inject({ url: '/api/offsite/status' })).json()).toEqual({ setUp: false, database: null, photos: null, warning: null });
    const dir = mkdtempSync(join(tmpdir(), 'tutor-os-'));
    try {
      const app2 = await makeApp(join(dir, 'absent.json'));
      expect((await app2.inject({ url: '/api/offsite/status' })).json()).toEqual({ setUp: false, database: null, photos: null, warning: null });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('STATE: returns only public fields and never leaks bytes, codes, paths or settings', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-os-'));
    try {
      const file = join(dir, 'status.json');
      writeFileSync(file, rec(NOW - 2 * DAY, NOW - HOUR, NOW - 2 * DAY));
      const app = await makeApp(file);
      const res = await app.inject({ url: '/api/offsite/status' });
      expect(res.statusCode).toBe(200);
      expect(Object.keys(res.json()).sort()).toEqual(['database', 'photos', 'setUp', 'warning']);
      expect(res.body).not.toMatch(/bytes|lastError|upload|1234|5678|since|status\.json/);
      expect(res.json()).toEqual({ setUp: true, database: { at: iso(NOW - HOUR) }, photos: { at: iso(NOW - 2 * DAY) }, warning: null });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('STATE: reports setUp true with warning both for damaged or unreadable status files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-os-'));
    try {
      const damaged = join(dir, 'bad.json');
      writeFileSync(damaged, '{broken');
      expect(readOffsiteStatusView(damaged, NOW)).toEqual({ setUp: true, database: null, photos: null, warning: 'both' });
      const folder = join(dir, 'as-dir');
      mkdirSync(folder);
      expect(readOffsiteStatusView(folder, NOW)).toEqual({ setUp: true, database: null, photos: null, warning: 'both' });
      const locked = join(dir, 'locked.json');
      writeFileSync(locked, rec(NOW, NOW, NOW));
      chmodSync(locked, 0o000);
      const app = await makeApp(locked);
      const lockedRes = await app.inject({ url: '/api/offsite/status' });
      expect(lockedRes.statusCode).toBe(200);
      expect(lockedRes.json()).toEqual({ setUp: true, database: null, photos: null, warning: 'both' });
      chmodSync(locked, 0o600);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('STATE: enforces the same host/origin guard as other parent routes', async () => {
    const app = await makeApp();
    expect((await app.inject({ url: '/api/offsite/status', headers: { host: '127.0.0.1:8787' } })).statusCode).toBe(200);
    const res = await app.inject({ url: '/api/offsite/status', headers: { host: 'evil.example' } });
    expect(res.statusCode).toBe(403);
  });
});
