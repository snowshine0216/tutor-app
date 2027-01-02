// Append-only migrations 18+ extracted from migrations.ts to stay under C10 module limits.
export const EXTRA_MIGRATIONS: readonly string[] = [
  // 18: T147 grading profile fingerprint per lab run row, so lab stats never mix profiles.
  `CREATE TABLE IF NOT EXISTS lab_run_profiles (
     id TEXT PRIMARY KEY,
     profile_key TEXT NOT NULL);`,
  // 19: T164 daily diary entries. New table only (CREATE TABLE IF NOT EXISTS), safe to re-run after downgrade.
  `CREATE TABLE IF NOT EXISTS diary (
     day TEXT PRIMARY KEY,
     text TEXT NOT NULL,
     version INTEGER NOT NULL,
     writer TEXT NOT NULL,
     seq INTEGER NOT NULL,
     updated INTEGER NOT NULL
   );`,
  // 20: T157 own questions. Older versions still start on this database; there a saved row counts as a practice answer.
  `CREATE TABLE IF NOT EXISTS added_questions (
     attempt_id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE,
     kind TEXT NOT NULL CHECK(kind IN ('wrong', 'right', 'saved')),
     created INTEGER NOT NULL);`,
  // 21: T172 original check time of refreshed attempts so summary and photo carry keep the row's check.
  `CREATE TABLE IF NOT EXISTS attempt_checks (
     attempt_id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE,
     ts INTEGER NOT NULL);`,
  // 22: custom HTML tabs (AUTOINCREMENT prevents ID reuse; HTML fetched separately from metadata).
  `CREATE TABLE IF NOT EXISTS html_tabs (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL UNIQUE,
     filename TEXT NOT NULL,
     html TEXT NOT NULL
   );`,
  // 23: T174 diary photos & videos metadata stored in private R2. Rollback-safe CREATE TABLE IF NOT EXISTS.
  `CREATE TABLE IF NOT EXISTS diary_media (
     id TEXT PRIMARY KEY, day TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('photo', 'video')),
     status TEXT NOT NULL CHECK(status IN ('pending', 'ready', 'deleting', 'cancelled')), mime TEXT NOT NULL,
     object_key TEXT NOT NULL, thumb_key TEXT, bytes INTEGER NOT NULL CHECK(bytes >= 1), duration_sec REAL, created INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS diary_media_day ON diary_media (day, status, created);`,
  // 24: T192 custom task sections and per-series layout. Additive tables only; older builds still start safely.
  `CREATE TABLE IF NOT EXISTS task_sections (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL UNIQUE,
     sort INTEGER NOT NULL,
     created INTEGER NOT NULL
   );
   CREATE INDEX IF NOT EXISTS task_sections_sort ON task_sections (sort, id);
   CREATE TABLE IF NOT EXISTS task_series_layout (
     series_id TEXT PRIMARY KEY REFERENCES task_series(id) ON DELETE CASCADE,
     section_id TEXT REFERENCES task_sections(id) ON DELETE SET NULL,
     manual_order INTEGER
   );
   CREATE INDEX IF NOT EXISTS task_series_layout_section ON task_series_layout (section_id, manual_order);`,
];
