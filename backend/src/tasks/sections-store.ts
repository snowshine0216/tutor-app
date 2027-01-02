// SQLite persistence for custom task sections and per-series layout/order (T192). Never logs names or titles.
import { isValidSectionName, type TaskSection } from '@tutor/shared';
import { newId } from '../brain/call';
import type { Db } from '../store/db';
import { inTaskTx } from './tx';

export type SeriesLayout = { sectionId: string | null; manualOrder: number | null };
type SectionError = 'bad_request' | 'not_found' | 'duplicate_name';
export type SectionOutcome<T> = { ok: true; value: T } | { ok: false; code: SectionError };

type RawSection = { id: string; name: string; sort: number };
type RawLayout = { series_id: string; section_id: string | null; manual_order: number | null };

const EMPTY_LAYOUT: SeriesLayout = { sectionId: null, manualOrder: null };

export const listTaskSections = (db: Db): TaskSection[] =>
  (db.prepare('SELECT id, name, sort FROM task_sections ORDER BY sort, id').all() as RawSection[])
    .map((r) => ({ id: r.id, name: r.name, sort: Number(r.sort) }));

export const getTaskSection = (db: Db, id: string): TaskSection | undefined => {
  const r = db.prepare('SELECT id, name, sort FROM task_sections WHERE id = ?').get(id) as RawSection | undefined;
  return r ? { id: r.id, name: r.name, sort: Number(r.sort) } : undefined;
};

const hasSectionNamed = (db: Db, name: string, excludeId?: string): boolean => {
  const row = excludeId
    ? db.prepare('SELECT id FROM task_sections WHERE name = ? AND id != ?').get(name, excludeId)
    : db.prepare('SELECT id FROM task_sections WHERE name = ?').get(name);
  return Boolean(row);
};

export const createTaskSection = (db: Db, name: string, clientId?: string): SectionOutcome<TaskSection> =>
  inTaskTx(db, () => {
    const trimmed = name.trim();
    if (!isValidSectionName(trimmed)) return { ok: false, code: 'bad_request' };
    const existing = clientId ? getTaskSection(db, clientId) : undefined;
    if (existing) {
      return existing.name === trimmed ? { ok: true, value: existing } : { ok: false, code: 'bad_request' };
    }
    if (hasSectionNamed(db, trimmed)) return { ok: false, code: 'duplicate_name' };
    const max = db.prepare('SELECT COALESCE(MAX(sort), 0) AS m FROM task_sections').get() as { m: number };
    const created: TaskSection = { id: clientId ?? newId(), name: trimmed, sort: Number(max.m) + 1 };
    db.prepare('INSERT INTO task_sections (id, name, sort, created) VALUES (?, ?, ?, ?)').run(created.id, created.name, created.sort, Date.now());
    return { ok: true, value: created };
  });

export const renameTaskSection = (db: Db, id: string, name: string): SectionOutcome<TaskSection> =>
  inTaskTx(db, () => {
    const trimmed = name.trim();
    if (!isValidSectionName(trimmed)) return { ok: false, code: 'bad_request' };
    const existing = getTaskSection(db, id);
    if (!existing) return { ok: false, code: 'not_found' };
    if (existing.name === trimmed) return { ok: true, value: existing };
    if (hasSectionNamed(db, trimmed, id)) return { ok: false, code: 'duplicate_name' };
    db.prepare('UPDATE task_sections SET name = ? WHERE id = ?').run(trimmed, id);
    return { ok: true, value: { ...existing, name: trimmed } };
  });

export const deleteTaskSection = (db: Db, id: string): SectionOutcome<{ deleted: true }> =>
  inTaskTx(db, () => {
    if (!getTaskSection(db, id)) return { ok: false, code: 'not_found' };
    db.prepare('UPDATE task_series_layout SET section_id = NULL, manual_order = NULL WHERE section_id = ?').run(id);
    db.prepare('DELETE FROM task_sections WHERE id = ?').run(id);
    return { ok: true, value: { deleted: true } };
  });

export const getSeriesLayout = (db: Db, seriesId: string): SeriesLayout => {
  const r = db.prepare('SELECT series_id, section_id, manual_order FROM task_series_layout WHERE series_id = ?').get(seriesId) as RawLayout | undefined;
  return r ? { sectionId: r.section_id, manualOrder: r.manual_order === null ? null : Number(r.manual_order) } : EMPTY_LAYOUT;
};

export const listSeriesLayouts = (db: Db): Map<string, SeriesLayout> => {
  const rows = db.prepare('SELECT series_id, section_id, manual_order FROM task_series_layout').all() as RawLayout[];
  return new Map(rows.map((r) => [r.series_id, {
    sectionId: r.section_id, manualOrder: r.manual_order === null ? null : Number(r.manual_order),
  }]));
};

export const upsertSeriesLayout = (db: Db, seriesId: string, sectionId: string | null, manualOrder: number | null): void => {
  db.prepare(`INSERT INTO task_series_layout (series_id, section_id, manual_order) VALUES (?, ?, ?)
    ON CONFLICT(series_id) DO UPDATE SET section_id = excluded.section_id, manual_order = excluded.manual_order`)
    .run(seriesId, sectionId, manualOrder);
};

const existingSeriesSections = (db: Db, ids: readonly string[]): Map<string, string | null> => {
  if (!ids.length) return new Map();
  const placeholders = ids.map(() => '?').join(',');
  const rows = db.prepare(`SELECT s.id, l.section_id FROM task_series s
    LEFT JOIN task_series_layout l ON l.series_id = s.id WHERE s.id IN (${placeholders})`).all(...ids) as { id: string; section_id: string | null }[];
  return new Map(rows.map((r) => [r.id, r.section_id]));
};

export const reorderTasks = (
  db: Db,
  sectionId: string | null,
  orderedIds: readonly string[],
  movedId?: string,
): SectionOutcome<{ sectionId: string | null; orderedIds: string[] }> =>
  inTaskTx(db, () => {
    if (sectionId !== null && !getTaskSection(db, sectionId)) return { ok: false, code: 'not_found' };
    if (movedId !== undefined && !existingSeriesSections(db, [movedId]).has(movedId)) return { ok: false, code: 'not_found' };
    const current = existingSeriesSections(db, orderedIds);
    const kept = orderedIds.filter((id) => current.has(id) && (id === movedId || current.get(id) === sectionId));
    kept.forEach((id, idx) => upsertSeriesLayout(db, id, sectionId, idx));
    return { ok: true, value: { sectionId, orderedIds: kept } };
  });
