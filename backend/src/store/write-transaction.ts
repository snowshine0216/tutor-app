import type { Db } from './db';

export const writeTransaction = <T,>(db: Db, write: () => T): T => {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = write();
    db.exec('COMMIT');
    return result;
  } catch (error) { db.exec('ROLLBACK'); throw error; }
};
