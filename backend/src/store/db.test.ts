import { describe, it, expect } from 'vitest';
import { openDb, migrate } from './db';

const tables = (db: ReturnType<typeof openDb>) =>
  db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map((r) => r.name);

describe('openDb', () => {
  it('creates every v1 table', () => {
    const db = openDb(':memory:');
    expect(tables(db)).toEqual(expect.arrayContaining(['attempts', 'lab_fixtures', 'lab_runs', 'schema_version', 'settings', 'usage']));
  });
  it('is idempotent: migrating twice keeps one version row', () => {
    const db = openDb(':memory:');
    migrate(db);
    const rows = db.prepare('SELECT version FROM schema_version').all();
    expect(rows).toHaveLength(1);
  });
});

it('preserves the notebook when upgrading again after a schema 2 server restart', () => {
  const db = openDb(':memory:');
  try {
    db.exec("INSERT INTO knowledge VALUES ('math', '凑十法', 'learned', '', 1)");
    // The previous server writes its own schema version on startup, leaving newer tables intact.
    db.exec('UPDATE schema_version SET version = 2');
    migrate(db);
    expect(db.prepare('SELECT topic FROM knowledge').get()?.topic).toBe('凑十法');
  } finally { db.close(); }
});

it('adds trace_export and nullable usage.code idempotently across a downgrade to v13 and preserves code on clear', async () => {
  const { recordUsage } = await import('../usage/ledger');
  const { clearTraceText } = await import('../trace/repo');
  const db = openDb(':memory:');
  try {
    expect(tables(db)).toContain('trace_export');
    expect(db.prepare('PRAGMA table_info(usage)').all().map((c) => c.name)).toContain('code');
    db.exec('UPDATE schema_version SET version = 13');
    migrate(db);
    recordUsage(db, { ts: 1, kind: 'brain', provider: 'deepseek', model: 'deepseek-flash', purpose: 'grade', cost: 0, currency: 'USD', ok: true, meta: { prompt: 'secret', reply: 'ok' } });
    clearTraceText(db);
    expect(db.prepare('SELECT code, meta FROM usage').get()).toEqual({ code: 'dev', meta: null });
  } finally { db.close(); }
});
