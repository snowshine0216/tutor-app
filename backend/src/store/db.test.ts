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
