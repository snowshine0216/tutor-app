// Append-only: never edit a shipped migration, add a new one.
export const MIGRATIONS: readonly string[] = [
  `CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL);
   CREATE TABLE attempts (
     id TEXT PRIMARY KEY, ts INTEGER NOT NULL, day TEXT NOT NULL, source TEXT NOT NULL, subject TEXT NOT NULL,
     skill TEXT NOT NULL, question TEXT NOT NULL, student TEXT NOT NULL, correct TEXT NOT NULL,
     is_right INTEGER NOT NULL, err TEXT NOT NULL DEFAULT '', level INTEGER, worksheet_id TEXT);
   CREATE INDEX attempts_ts ON attempts (ts);
   CREATE TABLE usage (
     id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, kind TEXT NOT NULL, provider TEXT NOT NULL,
     model TEXT NOT NULL, effort TEXT, purpose TEXT NOT NULL,
     input_tokens INTEGER NOT NULL DEFAULT 0, cached_input_tokens INTEGER NOT NULL DEFAULT 0,
     output_tokens INTEGER NOT NULL DEFAULT 0, reasoning_tokens INTEGER NOT NULL DEFAULT 0,
     input_audio_tokens INTEGER NOT NULL DEFAULT 0, cached_audio_tokens INTEGER NOT NULL DEFAULT 0,
     output_audio_tokens INTEGER NOT NULL DEFAULT 0,
     cost REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL, latency_ms INTEGER, ok INTEGER NOT NULL,
     error TEXT, ref TEXT, meta TEXT);
   CREATE INDEX usage_ts ON usage (ts);
   CREATE TABLE lab_fixtures (
     id TEXT PRIMARY KEY, ts INTEGER NOT NULL, subject TEXT NOT NULL, image_path TEXT NOT NULL,
     truth_json TEXT, note TEXT);
   CREATE TABLE lab_runs (
     id TEXT PRIMARY KEY, ts INTEGER NOT NULL, fixture_id TEXT, provider TEXT NOT NULL, model TEXT NOT NULL,
     effort TEXT NOT NULL, items_json TEXT, accuracy REAL, latency_ms INTEGER, cost REAL, currency TEXT,
     ok INTEGER NOT NULL, error TEXT);`,
  // 2: grading cache (same photo + subject + model + effort + prompt → stored parsed reply).
  `CREATE TABLE grade_cache (
     key TEXT PRIMARY KEY, ts INTEGER NOT NULL, model TEXT NOT NULL, effort TEXT NOT NULL,
     reply_json TEXT NOT NULL, hits INTEGER NOT NULL DEFAULT 0);`,
  `CREATE TABLE IF NOT EXISTS knowledge (
     subject TEXT NOT NULL, topic TEXT COLLATE NOCASE NOT NULL, state TEXT NOT NULL,
     note TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(subject, topic));`,
  // Keep the original table writable by older servers. Identity follows subject/title edits.
  `CREATE TABLE IF NOT EXISTS knowledge_details (
     id INTEGER PRIMARY KEY, subject TEXT NOT NULL, topic TEXT COLLATE NOCASE NOT NULL,
     learnedOn TEXT NOT NULL, pitfalls TEXT NOT NULL DEFAULT '', UNIQUE(subject,topic),
     FOREIGN KEY(subject,topic) REFERENCES knowledge(subject,topic) ON UPDATE CASCADE ON DELETE CASCADE);
   INSERT OR IGNORE INTO knowledge_details(subject,topic,learnedOn)
     SELECT subject,topic,date(updated/1000,'unixepoch','localtime') FROM knowledge;
   CREATE TRIGGER IF NOT EXISTS knowledge_insert AFTER INSERT ON knowledge BEGIN
     INSERT INTO knowledge_details(subject,topic,learnedOn)
       VALUES(new.subject,new.topic,date(new.updated/1000,'unixepoch','localtime'));
   END;`,
  `CREATE TABLE IF NOT EXISTS knowledge_links (
     attemptId TEXT REFERENCES attempts(id) ON DELETE CASCADE,
     knowledgeId INTEGER REFERENCES knowledge_details(id) ON DELETE CASCADE,
     linked INTEGER NOT NULL, PRIMARY KEY(attemptId,knowledgeId));`,
  `CREATE TABLE IF NOT EXISTS deleted_attempts (id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE);
   CREATE TABLE IF NOT EXISTS attempt_originals (id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE, question TEXT NOT NULL, subject TEXT NOT NULL);`,
  // 7: mistake fail_count for repeat misses (idempotent extension table) and saved custom worksheet prompts library.
  `CREATE TABLE IF NOT EXISTS attempt_stats (
     id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE,
     fail_count INTEGER NOT NULL DEFAULT 1
   );
   CREATE TABLE IF NOT EXISTS saved_prompts (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, prompt TEXT NOT NULL,
     subject TEXT NOT NULL DEFAULT '', updated INTEGER NOT NULL
   );`,
  // 8: one reading occurrence per lesson/question, even when its mistake reuses an older row.
  `CREATE TABLE IF NOT EXISTS reading_sessions (
     id TEXT PRIMARY KEY,
     attempt_id TEXT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE
   );`,
  // 9: optional original diagram crops (T107 C). A figure is staged under a server-issued id scoped to
  // lesson/worksheet + item occurrence (n, part), then linked to an attempt in the attempt's own transaction.
  // attempt_figures keeps the identity (scope, n, part, hash) even after the crop file is revoked, so a deleted
  // row still masks older rows of the same figure. hash '' + missing 1 = a known visual question saved without one.
  `CREATE TABLE IF NOT EXISTS figures (
     id TEXT PRIMARY KEY, scope TEXT NOT NULL, n INTEGER NOT NULL, part TEXT NOT NULL DEFAULT '',
     hash TEXT NOT NULL, mime TEXT NOT NULL, bytes INTEGER NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
     file TEXT NOT NULL, created INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS figures_scope ON figures (scope, n, part);
   CREATE TABLE IF NOT EXISTS attempt_figures (
     attempt_id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE,
     figure_id TEXT REFERENCES figures(id), scope TEXT NOT NULL, n INTEGER NOT NULL, part TEXT NOT NULL DEFAULT '',
     hash TEXT NOT NULL DEFAULT '', missing INTEGER NOT NULL DEFAULT 0);
   CREATE INDEX IF NOT EXISTS attempt_figures_figure ON attempt_figures (figure_id);`,
  // 10: stable source-photo identity (T107 review #5). `source` is a hash of the uploaded photo, so recognising the same
  // photo in a new lesson keeps one item identity; no row (older attempts, other saves) falls back to the scope.
  `CREATE TABLE IF NOT EXISTS attempt_figure_sources (
     attempt_id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE, source TEXT NOT NULL);`,
  // 11: server-established occurrences (T107 review #3/#6). Reading a photo records one row per item under its worksheet or
  // lesson (scope): occ is the occurrence id the item was stamped with, n/part are the printed number and label (display
  // data only), qkey is the normalised question text. From here on the `n` column of figures and attempt_figures holds
  // the occurrence id (a reading question's position already was one) and `part` stays ''; nothing is altered, so the
  // migration is a plain CREATE and re-runs safely after a downgrade.
  `CREATE TABLE IF NOT EXISTS figure_occurrences (
     scope TEXT NOT NULL, occ INTEGER NOT NULL, seq INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0, part TEXT NOT NULL DEFAULT '',
     qkey TEXT NOT NULL, PRIMARY KEY (scope, occ, seq));`,
  // 12: T107 review #4/#7 (figure_occurrence_meta). visual: the server's own record that the occurrence is a diagram or an unplaced figure (so a voice
  // save can record it missing without trusting the browser). recorded: when the occurrence was recorded; a crop staged
  // before that belongs to an earlier generation and is never chosen. figure_pending: an attempt saved while its crop was
  // still uploading; the upload that completes for that exact occurrence links it (then the row is gone).
  // Plain CREATEs (no ALTER), so the migration re-runs safely after a downgrade like 11 does.
  `CREATE TABLE IF NOT EXISTS figure_occurrence_meta (
     scope TEXT NOT NULL, occ INTEGER NOT NULL, visual INTEGER NOT NULL DEFAULT 0, recorded INTEGER NOT NULL, PRIMARY KEY (scope, occ));
   CREATE TABLE IF NOT EXISTS figure_pending (
     attempt_id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE, scope TEXT NOT NULL, occ INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS figure_pending_occ ON figure_pending (scope, occ);`,
  // 13: preserve manual review requests independently of the first answer, including existing reviews.
  `CREATE TABLE IF NOT EXISTS attempt_reviews (
     attempt_id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE, at TEXT NOT NULL);
   INSERT OR IGNORE INTO attempt_reviews SELECT id, ts FROM attempts WHERE err='review';`,
  // 14: T124 Phoenix trace export cursor and pending clear mark. usage.code is added idempotently in db.ts.
  `CREATE TABLE IF NOT EXISTS trace_export (
     id INTEGER PRIMARY KEY CHECK (id = 1), db_id TEXT NOT NULL,
     last_id INTEGER NOT NULL DEFAULT 0, skipped INTEGER NOT NULL DEFAULT 0, clear_at INTEGER);`,
  // 15: T127 worksheet photo per attempt row (whole page or parent upload). origin: sheet | parent | none (removed).
  // attempt_sources: the photo a 拍照读题 row came from (first 16 characters of its hash); 检查 rows have worksheet_id.
  `CREATE TABLE IF NOT EXISTS attempt_photos (
     attempt_id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE,
     file TEXT NOT NULL DEFAULT '',
     origin TEXT NOT NULL CHECK(origin IN ('sheet', 'parent', 'none')));
   CREATE INDEX IF NOT EXISTS attempt_photos_file ON attempt_photos (file);
   CREATE TABLE IF NOT EXISTS attempt_sources (
     attempt_id TEXT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE,
     photo TEXT NOT NULL);
   CREATE INDEX IF NOT EXISTS attempt_sources_photo ON attempt_sources (photo);
   CREATE INDEX IF NOT EXISTS attempts_worksheet ON attempts (worksheet_id, ts);
   CREATE INDEX IF NOT EXISTS reading_sessions_attempt ON reading_sessions (attempt_id);
   CREATE INDEX IF NOT EXISTS usage_purpose_ref ON usage (purpose, ref);`,
  // 16: T161 tasks for the 今天 tab. New tables only (CREATE TABLE IF NOT EXISTS), safe to re-run after downgrade.
  `CREATE TABLE IF NOT EXISTS task_series (
     id TEXT PRIMARY KEY,
     title TEXT NOT NULL,
     subject TEXT NOT NULL CHECK(subject IN ('chinese', 'math', 'english', 'other')),
     detail TEXT NOT NULL DEFAULT '',
     repeat TEXT NOT NULL CHECK(repeat IN ('none', 'daily', 'weekdays', 'weekly')),
     weekdays INTEGER NOT NULL DEFAULT 0,
     start_day TEXT NOT NULL,
     end_day TEXT,
     sort INTEGER NOT NULL
   );
   CREATE INDEX IF NOT EXISTS task_series_sort ON task_series (sort, id);
   CREATE TABLE IF NOT EXISTS task_days (
     series_id TEXT NOT NULL REFERENCES task_series(id),
     day TEXT NOT NULL,
     done INTEGER NOT NULL DEFAULT 0 CHECK(done IN (0, 1)),
     minutes INTEGER CHECK(minutes IS NULL OR (minutes >= 1 AND minutes <= 600)),
     difficulty TEXT CHECK(difficulty IS NULL OR difficulty IN ('easy', 'right', 'hard')),
     note TEXT NOT NULL DEFAULT '',
     skipped INTEGER NOT NULL DEFAULT 0 CHECK(skipped IN (0, 1)),
     PRIMARY KEY (series_id, day)
   );
   CREATE TABLE IF NOT EXISTS task_photos (
     series_id TEXT NOT NULL REFERENCES task_series(id),
     day TEXT NOT NULL,
     file TEXT NOT NULL,
     added INTEGER NOT NULL,
     PRIMARY KEY (series_id, day, file)
   );
   CREATE INDEX IF NOT EXISTS task_photos_file ON task_photos (file);`,
  // 17: explanation counts are independent of attempts. Keep counted occurrences after a parent deletes the text.
  `CREATE TABLE IF NOT EXISTS explained_questions (
     id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT NOT NULL, question TEXT NOT NULL, figure_key TEXT,
     first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, count INTEGER NOT NULL);
   CREATE INDEX IF NOT EXISTS explained_questions_last ON explained_questions (last_at DESC, id DESC);
   CREATE TABLE IF NOT EXISTS explained_readings (
     reading_id TEXT NOT NULL, n INTEGER NOT NULL,
     question_id INTEGER REFERENCES explained_questions(id) ON DELETE SET NULL,
     PRIMARY KEY (reading_id, n));
   CREATE INDEX IF NOT EXISTS explained_readings_question ON explained_readings (question_id, reading_id);`,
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
     id TEXT PRIMARY KEY,
     day TEXT NOT NULL,
     kind TEXT NOT NULL CHECK(kind IN ('photo', 'video')),
     status TEXT NOT NULL CHECK(status IN ('pending', 'ready', 'deleting')),
     mime TEXT NOT NULL,
     object_key TEXT NOT NULL,
     thumb_key TEXT,
     bytes INTEGER NOT NULL CHECK(bytes >= 1),
     duration_sec REAL,
     created INTEGER NOT NULL
   );
   CREATE INDEX IF NOT EXISTS diary_media_day ON diary_media (day, status, created);`,
];
