// SQLite storage for custom HTML tabs. Metadata is queried separately from HTML content.
import type { Db } from '../store/db';
import type { HtmlTabFile, HtmlTabUpload } from './validate';

type HtmlTabMeta = { id: string; name: string; filename: string };
type CreateOutcome = { ok: true; tabs: HtmlTabMeta[] } | { ok: false; code: 'duplicate' };
type ReplaceOutcome = { ok: true; tabs: HtmlTabMeta[] } | { ok: false; code: 'not_found' };

type RawMeta = { id: number | string; name: string; filename: string };

const toMeta = (row: RawMeta): HtmlTabMeta => ({
  id: String(row.id),
  name: String(row.name),
  filename: String(row.filename),
});

const isUniqueError = (err: unknown): boolean =>
  err instanceof Error && /UNIQUE/i.test(err.message);

export const listHtmlTabs = (db: Db): HtmlTabMeta[] =>
  (db.prepare('SELECT id, name, filename FROM html_tabs ORDER BY id ASC').all() as RawMeta[]).map(toMeta);

export const getHtmlTabHtml = (db: Db, id: number): string | null => {
  const row = db.prepare('SELECT html FROM html_tabs WHERE id = ?').get(id) as { html: string } | undefined;
  return row ? String(row.html) : null;
};

export const createHtmlTab = (db: Db, input: HtmlTabUpload): CreateOutcome => {
  const existing = db.prepare('SELECT 1 FROM html_tabs WHERE name = ?').get(input.name);
  if (existing) return { ok: false, code: 'duplicate' };
  try {
    db.prepare('INSERT INTO html_tabs (name, filename, html) VALUES (?, ?, ?)')
      .run(input.name, input.filename, input.html);
  } catch (err) {
    if (isUniqueError(err)) return { ok: false, code: 'duplicate' };
    throw err;
  }
  return { ok: true, tabs: listHtmlTabs(db) };
};

export const replaceHtmlTab = (db: Db, id: number, input: HtmlTabFile): ReplaceOutcome => {
  const result = db.prepare('UPDATE html_tabs SET filename = ?, html = ? WHERE id = ?')
    .run(input.filename, input.html, id);
  if (Number(result.changes) === 0) return { ok: false, code: 'not_found' };
  return { ok: true, tabs: listHtmlTabs(db) };
};

export const deleteHtmlTab = (db: Db, id: number): ReplaceOutcome => {
  const result = db.prepare('DELETE FROM html_tabs WHERE id = ?').run(id);
  if (Number(result.changes) === 0) return { ok: false, code: 'not_found' };
  return { ok: true, tabs: listHtmlTabs(db) };
};
