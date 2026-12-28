import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') && !entry.name.includes('fuzz-helpers') ? [full] : [];
  });

const ALLOWED_UNFILTERED = new Set([
  'figures/feature.ts',
  'memory/attempts.ts',
  'memory/links.ts',
  'routes/memory.ts',
  'routes/practice.ts',
  'photos/cleanup.ts',
]);

const ALLOWED_RAW_ATTEMPTS_SQL = new Set([
  'figures/feature.ts',
  'memory/attempts.ts',
  'memory/links.ts',
  'photos/carry.ts',
  'photos/link.ts',
  'routes/added-questions.ts',
  'routes/attempt-management.ts',
  'routes/figures.ts',
  'routes/photos.ts',
  'store/migrations.ts',
]);

describe('T157 saved-question query guard', () => {
  it('only allowlisted modules may read attempts including saved questions', { meta: { guards: ['R394.7'] } }, () => {
    const files = walk(SRC);
    const unfiltered = files
      .filter((f) => /\b(listAttemptsWithSaved|forTopicWithSaved|attemptQueryWithSaved)\b/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(SRC, f));
    expect(unfiltered.filter((f) => !ALLOWED_UNFILTERED.has(f))).toEqual([]);
  });

  it('only allowlisted modules may run raw FROM/JOIN queries on attempts', { meta: { guards: ['R394.8'] } }, () => {
    const files = walk(SRC);
    const raw = files
      .filter((f) => /\b(?:FROM|JOIN)\s+attempts\b/i.test(readFileSync(f, 'utf8')))
      .map((f) => relative(SRC, f));
    expect(raw.filter((f) => !ALLOWED_RAW_ATTEMPTS_SQL.has(f))).toEqual([]);
  });
});
