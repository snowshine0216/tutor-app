import { closeSync, existsSync, fchownSync, fsyncSync, lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { historyMarker, MISSING_HISTORY } from './database-history.ts';
import { writeAtomic } from './files.ts';
import { createExclusive, regularStat } from './safe-files.ts';
import { readState } from './state.ts';

const emptyDatabase = (stateDir: string): Buffer => {
  const folder = mkdtempSync(join(stateDir, '.bootstrap-'));
  const file = join(folder, 'tutor.sqlite');
  try {
    const db = new DatabaseSync(file);
    try { db.exec('VACUUM'); } finally { db.close(); }
    return readFileSync(file);
  } finally { rmSync(folder, { recursive: true, force: true }); }
};

const createFirstDatabase = (stateDir: string, database: string): void => {
  const owner = lstatSync(dirname(database));
  if (!owner.isDirectory()) throw new Error('Tutor data directory is not a regular directory');
  const image = emptyDatabase(stateDir);
  const fd = createExclusive(database);
  try {
    writeFileSync(fd, image);
    fchownSync(fd, owner.uid, owner.gid);
    fsyncSync(fd);
  } finally { closeSync(fd); }
};

const checkDatabase = (stateDir: string, database: string): void => {
  const marker = historyMarker(stateDir);
  if (!regularStat(database)) {
    if (existsSync(marker) || readState({ stateDir }).live) throw new Error(MISSING_HISTORY);
    createFirstDatabase(stateDir, database);
  }
  if (!existsSync(marker)) writeAtomic(marker, '');
};

const [stateDir, database] = process.argv.slice(2);
try {
  if (!stateDir || !database) throw new Error('Tutor database check needs the deploy state and database paths');
  checkDatabase(stateDir, database);
} catch (error) {
  console.error(error instanceof Error ? error.message : MISSING_HISTORY);
  process.exitCode = 255;
}
