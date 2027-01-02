// Shared IMMEDIATE transaction wrapper for task and section SQLite mutations.
import type { Db } from '../store/db';

export const inTaskTx = <T,>(db: Db, fn: () => T): T => {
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
