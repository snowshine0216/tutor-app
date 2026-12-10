// Lab ground truth: the photo lives in <dataDir>/lab/ (git-ignored), the typed answers in SQLite.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '../store/db';
import type { TruthItem } from './score';

export type FixtureInput = { image: string; mime: string; subject: string; truth: TruthItem[]; note?: string };
export type FixtureMeta = { id: string; ts: number; subject: string; note: string | null; truth: TruthItem[] };

const SAFE_ID = /^[\w-]+$/;
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export const saveFixture = (db: Db, dataDir: string, f: FixtureInput, at: { id: string; ts: number }) => {
  if (!SAFE_ID.test(at.id)) throw new Error(`unsafe fixture id: ${at.id}`);
  const dir = join(dataDir, 'lab');
  const imagePath = join(dir, `${at.id}.${EXT[f.mime] ?? 'jpg'}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(imagePath, Buffer.from(f.image, 'base64'));
  db.prepare('INSERT INTO lab_fixtures (id, ts, subject, image_path, truth_json, note) VALUES (?,?,?,?,?,?)')
    .run(at.id, at.ts, f.subject, imagePath, JSON.stringify(f.truth), f.note ?? null);
  return { id: at.id, imagePath };
};

type Raw = { id: string; ts: number; subject: string; image_path: string; truth_json: string | null; note: string | null };
const meta = (r: Raw): FixtureMeta => ({
  id: r.id, ts: Number(r.ts), subject: r.subject, note: r.note, truth: r.truth_json ? (JSON.parse(r.truth_json) as TruthItem[]) : [],
});
const row = (db: Db, id: string) => db.prepare('SELECT * FROM lab_fixtures WHERE id = ?').get(id) as Raw | undefined;

export const listFixtures = (db: Db): FixtureMeta[] =>
  (db.prepare('SELECT * FROM lab_fixtures ORDER BY ts DESC').all() as Raw[]).map(meta);

export const getFixture = (db: Db, id: string) => {
  const r = row(db, id);
  if (!r) return null;
  const ext = r.image_path.split('.').pop() ?? 'jpg';
  return { ...meta(r), mime: MIME[ext] ?? 'image/jpeg', image: readFileSync(r.image_path).toString('base64') };
};

export const deleteFixture = (db: Db, id: string): void => {
  const r = row(db, id);
  if (!r) return;
  rmSync(r.image_path, { force: true });
  db.prepare('DELETE FROM lab_fixtures WHERE id = ?').run(id);
};
