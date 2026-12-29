// SQLite persistence and conflict-merge rules for daily diary entries. Rows are never deleted or logged.
import type { Db } from '../store/db';

export const MAX_DIARY_LENGTH = 20_000;

type DiaryEntry = { day: string; text: string; version: number };
type DiaryPutInput = { text: string; base: number; writer: string; seq: number };
type DiaryPutValue = DiaryEntry & { merged: boolean; other?: string };
type DiaryPutOutcome =
  | { ok: true; value: DiaryPutValue }
  | { ok: false; code: 'too_long'; text: string; version: number };

type RawRow = { day: string; text: string; version: number; writer: string; seq: number; updated: number };

export const mergeDiaryText = (stored: string, incoming: string): string => {
  if (stored.includes(incoming)) return stored;
  if (incoming.includes(stored)) return incoming;
  return `${incoming}\n\n${stored}`;
};

const inTx = <T,>(db: Db, fn: () => T): T => {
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

const getRow = (db: Db, day: string): RawRow | undefined =>
  db.prepare('SELECT day, text, version, writer, seq, updated FROM diary WHERE day = ?').get(day) as RawRow | undefined;

export const getDiaryRange = (db: Db, from: string, to: string): { days: DiaryEntry[] } => {
  const rows = db.prepare(
    'SELECT day, text, version FROM diary WHERE day >= ? AND day <= ? ORDER BY day ASC',
  ).all(from, to) as DiaryEntry[];
  return { days: rows.map((r) => ({ day: String(r.day), text: String(r.text), version: Number(r.version) })) };
};

const writeMerged = (db: Db, day: string, row: RawRow, input: DiaryPutInput, now: number): DiaryPutOutcome => {
  const other = row.text;
  const text = mergeDiaryText(other, input.text);
  if (text.length > MAX_DIARY_LENGTH) {
    return { ok: false, code: 'too_long', text: other, version: row.version };
  }
  const version = row.version + 1;
  // Clear writer so a later retry from the same writer merges again instead of overwriting.
  db.prepare('UPDATE diary SET text = ?, version = ?, writer = ?, seq = ?, updated = ? WHERE day = ?')
    .run(text, version, '', input.seq, now, day);
  return { ok: true, value: { day, text, version, merged: true, other } };
};

const updateNormal = (db: Db, day: string, row: RawRow, input: DiaryPutInput, now: number): DiaryPutOutcome => {
  const version = row.version + 1;
  db.prepare('UPDATE diary SET text = ?, version = ?, writer = ?, seq = ?, updated = ? WHERE day = ?')
    .run(input.text, version, input.writer, input.seq, now, day);
  return { ok: true, value: { day, text: input.text, version, merged: false } };
};

export const putDiaryDay = (db: Db, day: string, input: DiaryPutInput, now = Date.now()): DiaryPutOutcome =>
  inTx(db, () => {
    const row = getRow(db, day);
    if (!row) {
      db.prepare('INSERT INTO diary (day, text, version, writer, seq, updated) VALUES (?, ?, 1, ?, ?, ?)')
        .run(day, input.text, input.writer, input.seq, now);
      return { ok: true, value: { day, text: input.text, version: 1, merged: false } };
    }
    if (input.base === row.version) return updateNormal(db, day, row, input, now);
    if (input.writer === row.writer) {
      if (input.seq <= row.seq) {
        return { ok: true, value: { day, text: row.text, version: row.version, merged: false } };
      }
      return updateNormal(db, day, row, input, now);
    }
    return writeMerged(db, day, row, input, now);
  });
