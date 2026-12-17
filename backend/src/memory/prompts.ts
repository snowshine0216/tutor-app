// Reusable parent custom worksheet prompts stored in SQLite (used on /parent/dashboard and /parent/knowledge).
import type { Subject } from '@tutor/shared';
import { newId } from '../brain/call';
import type { Db } from '../store/db';

export type SavedPrompt = {
  id: string;
  name: string;
  prompt: string;
  subject: Subject | '';
  updated: number;
};

type Raw = Record<string, string | number | null>;
const fromRow = (r: Raw): SavedPrompt => ({
  id: String(r.id),
  name: String(r.name),
  prompt: String(r.prompt),
  subject: (r.subject ? String(r.subject) : '') as Subject | '',
  updated: Number(r.updated),
});

export const listSavedPrompts = (db: Db): SavedPrompt[] =>
  (db.prepare('SELECT id, name, prompt, subject, updated FROM saved_prompts ORDER BY updated DESC, id DESC').all() as Raw[]).map(fromRow);

export const saveCustomPrompt = (
  db: Db,
  input: { id?: string; name: string; prompt: string; subject?: Subject | '' },
  now = new Date(),
): SavedPrompt => {
  const id = input.id?.trim() || newId();
  const row: SavedPrompt = {
    id,
    name: input.name.trim(),
    prompt: input.prompt.trim(),
    subject: input.subject ?? '',
    updated: now.getTime(),
  };
  db.prepare(`INSERT INTO saved_prompts (id, name, prompt, subject, updated) VALUES (?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, prompt=excluded.prompt, subject=excluded.subject, updated=excluded.updated`)
    .run(row.id, row.name, row.prompt, row.subject, row.updated);
  return row;
};

export const deleteSavedPrompt = (db: Db, id: string): boolean =>
  Number(db.prepare('DELETE FROM saved_prompts WHERE id=?').run(id).changes) > 0;
