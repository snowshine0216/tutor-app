import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { migrate, openDb, type Db } from '../store/db';
import { MIGRATIONS } from '../store/migrations';
import { applyEditTask, createTaskSeries, listTasksInRange, putTaskDay } from './store';
import {
  createTaskSection,
  deleteTaskSection,
  getSeriesLayout,
  getTaskSection,
  listTaskSections,
  renameTaskSection,
  reorderTasks,
} from './sections-store';

let db: Db | undefined;
afterEach(() => { db?.close(); db = undefined; });

const open = () => { db = openDb(':memory:'); return db; };
const taskInput = (over: Record<string, unknown> = {}) => ({
  title: '口算', subject: 'math' as const, detail: '', repeat: 'daily' as const,
  weekdays: 0, startDay: '2026-12-01', endDay: null, ...over,
});

describe('Migration 24 rollback safety', () => {
  it('creates task_sections and task_series_layout without altering task_series or task_days and re-runs cleanly', () => {
    const d = open();
    const s = createTaskSeries(d, taskInput({ title: '旧任务' }));
    expect(s.ok).toBe(true);
    d.prepare('UPDATE schema_version SET version = ?').run(MIGRATIONS.length - 1);
    migrate(d);
    expect(d.prepare('SELECT version FROM schema_version').get()).toEqual({ version: MIGRATIONS.length });
    const cols = (d.prepare('PRAGMA table_info(task_series)').all() as { name: string }[]).map((c) => c.name);
    expect(cols).not.toContain('section_id');
    expect(cols).not.toContain('manual_order');
    expect(listTasksInRange(d, '2026-12-01', '2026-12-01').days[0].tasks[0]).toMatchObject({ sectionId: null, manualOrder: null });
  });
});

describe('section CRUD and validation', () => {
  it('creates, lists, renames, and supports idempotent clientId', () => {
    const d = open();
    const cid = randomUUID();
    const c1 = createTaskSection(d, '  晨读  ', cid);
    expect(c1).toEqual({ ok: true, value: { id: cid, name: '晨读', sort: 1 } });
    expect(createTaskSection(d, '晨读', cid)).toEqual(c1);
    expect(createTaskSection(d, '晚读', cid)).toEqual({ ok: false, code: 'bad_request' });
    const c2 = createTaskSection(d, '运动');
    expect(c2.ok && c2.value.sort).toBe(2);
    expect(listTaskSections(d).map((s) => s.name)).toEqual(['晨读', '运动']);
    expect(renameTaskSection(d, cid, ' 早读 ')).toEqual({ ok: true, value: { id: cid, name: '早读', sort: 1 } });
    expect(getTaskSection(d, cid)?.name).toBe('早读');
  });

  it('rejects reserved, invalid, duplicate names, and missing ids', () => {
    const d = open();
    const a = createTaskSection(d, '晨读');
    expect(a.ok).toBe(true);
    const id = a.ok ? a.value.id : '';
    ['', '  ', 'a'.repeat(31), '待完成', '已完成'].forEach((bad) => {
      expect(createTaskSection(d, bad)).toEqual({ ok: false, code: 'bad_request' });
      expect(renameTaskSection(d, id, bad)).toEqual({ ok: false, code: 'bad_request' });
    });
    const b = createTaskSection(d, '运动');
    expect(createTaskSection(d, '晨读')).toEqual({ ok: false, code: 'duplicate_name' });
    expect(renameTaskSection(d, b.ok ? b.value.id : '', '晨读')).toEqual({ ok: false, code: 'duplicate_name' });
    expect(renameTaskSection(d, 'missing', '新')).toEqual({ ok: false, code: 'not_found' });
    expect(deleteTaskSection(d, 'missing')).toEqual({ ok: false, code: 'not_found' });
  });

  it('deletes a section returning tasks to default alphabetical without losing records or photos', () => {
    const d = open();
    const sec = createTaskSection(d, '晨读');
    if (!sec.ok) throw new Error('expected ok');
    const t = createTaskSeries(d, taskInput({ sectionId: sec.value.id }));
    if (!t.ok) throw new Error('expected ok');
    reorderTasks(d, sec.value.id, [t.value.id], t.value.id);
    putTaskDay(d, t.value.id, '2026-12-01', { done: true, note: 'keep' });
    const file = `${'a'.repeat(64)}.jpg`;
    d.prepare('INSERT INTO task_photos (series_id, day, file, added) VALUES (?, ?, ?, ?)').run(t.value.id, '2026-12-01', file, 1);
    expect(deleteTaskSection(d, sec.value.id)).toEqual({ ok: true, value: { deleted: true } });
    expect(getSeriesLayout(d, t.value.id)).toEqual({ sectionId: null, manualOrder: null });
    const row = listTasksInRange(d, '2026-12-01', '2026-12-01').days[0].tasks[0];
    expect(row).toMatchObject({ id: t.value.id, done: true, note: 'keep', sectionId: null, manualOrder: null, photos: [{ name: file }] });
  });
});

describe('task store layout integration', () => {
  it('validates sectionId on create and includes it in idempotency fingerprint', () => {
    const d = open();
    expect(createTaskSeries(d, taskInput({ sectionId: 'missing' }))).toEqual({ ok: false, code: 'not_found' });
    const sec = createTaskSection(d, '晨读');
    if (!sec.ok) throw new Error('expected ok');
    const cid = randomUUID();
    const created = createTaskSeries(d, taskInput({ sectionId: sec.value.id }), cid);
    expect(created.ok && created.value.sectionId).toBe(sec.value.id);
    expect(createTaskSeries(d, taskInput({ sectionId: sec.value.id }), cid)).toEqual(created);
    expect(createTaskSeries(d, taskInput({ sectionId: null }), cid)).toEqual({ ok: false, code: 'bad_request' });
  });

  it('inherits sectionId and manualOrder on day and onward split when sectionId is omitted', () => {
    const d = open();
    const sec = createTaskSection(d, '晨读');
    if (!sec.ok) throw new Error('expected ok');
    const t = createTaskSeries(d, taskInput({ title: '朗读', sectionId: sec.value.id }));
    if (!t.ok) throw new Error('expected ok');
    reorderTasks(d, sec.value.id, [t.value.id], t.value.id);
    const dayEdit = applyEditTask(d, t.value.id, '2026-12-02', 'day', { title: '特例' });
    expect(dayEdit.ok && getSeriesLayout(d, dayEdit.value.id)).toEqual({ sectionId: sec.value.id, manualOrder: 0 });
    const onward = applyEditTask(d, t.value.id, '2026-12-04', 'onward', { title: '新版' });
    expect(onward.ok && getSeriesLayout(d, onward.value.id)).toEqual({ sectionId: sec.value.id, manualOrder: 0 });
    expect(getSeriesLayout(d, t.value.id)).toEqual({ sectionId: sec.value.id, manualOrder: 0 });
  });

  it('resets manualOrder when moving section via edit and leaves prior split occurrences untouched', () => {
    const d = open();
    const s1 = createTaskSection(d, 'A');
    const s2 = createTaskSection(d, 'B');
    if (!s1.ok || !s2.ok) throw new Error('expected ok');
    const t = createTaskSeries(d, taskInput({ title: '朗读', sectionId: s1.value.id }));
    if (!t.ok) throw new Error('expected ok');
    reorderTasks(d, s1.value.id, [t.value.id], t.value.id);
    const sameSec = applyEditTask(d, t.value.id, '2026-12-02', 'onward', { sectionId: s1.value.id });
    if (!sameSec.ok) throw new Error('expected ok');
    expect(getSeriesLayout(d, sameSec.value.id)).toEqual({ sectionId: s1.value.id, manualOrder: 0 });
    const moved = applyEditTask(d, sameSec.value.id, '2026-12-03', 'onward', { sectionId: s2.value.id });
    expect(moved.ok && getSeriesLayout(d, moved.value.id)).toEqual({ sectionId: s2.value.id, manualOrder: null });
    expect(getSeriesLayout(d, sameSec.value.id)).toEqual({ sectionId: s1.value.id, manualOrder: 0 });
    expect(getSeriesLayout(d, t.value.id)).toEqual({ sectionId: s1.value.id, manualOrder: 0 });
    expect(applyEditTask(d, t.value.id, '2026-12-01', 'day', { sectionId: 'missing' })).toEqual({ ok: false, code: 'not_found' });
  });

  it('reorders atomically, validates movedId/sectionId, ignores concurrently deleted siblings, and sorts range output', () => {
    const d = open();
    const t1 = createTaskSeries(d, taskInput({ title: '口算10' }));
    const t2 = createTaskSeries(d, taskInput({ title: '口算2' }));
    const t3 = createTaskSeries(d, taskInput({ title: '背诵' }));
    if (!t1.ok || !t2.ok || !t3.ok) throw new Error('expected ok');
    expect(listTasksInRange(d, '2026-12-01', '2026-12-01').days[0].tasks.map((t) => t.title))
      .toEqual(['背诵', '口算2', '口算10']);
    expect(reorderTasks(d, 'missing', [t1.value.id])).toEqual({ ok: false, code: 'not_found' });
    expect(reorderTasks(d, null, [t1.value.id], 'missing')).toEqual({ ok: false, code: 'not_found' });
    const res = reorderTasks(d, null, [t1.value.id, randomUUID(), t3.value.id, t2.value.id], t1.value.id);
    expect(res).toEqual({ ok: true, value: { sectionId: null, orderedIds: [t1.value.id, t3.value.id, t2.value.id] } });
    expect(listTasksInRange(d, '2026-12-01', '2026-12-01').days[0].tasks.map((t) => [t.id, t.manualOrder]))
      .toEqual([[t1.value.id, 0], [t3.value.id, 1], [t2.value.id, 2]]);
    const updated = putTaskDay(d, t1.value.id, '2026-12-01', { done: true });
    expect(updated.ok && { sectionId: updated.value.sectionId, manualOrder: updated.value.manualOrder })
      .toEqual({ sectionId: null, manualOrder: 0 });
  });

  it('does not pull a sibling moved by another device back into a stale section reorder (B5)', () => {
    const d = open();
    const sec = createTaskSection(d, '晨读');
    const a = createTaskSeries(d, taskInput({ title: 'Alpha' }));
    const b = createTaskSeries(d, taskInput({ title: 'Beta' }));
    if (!sec.ok || !a.ok || !b.ok) throw new Error('expected ok');
    expect(reorderTasks(d, sec.value.id, [a.value.id], a.value.id).ok).toBe(true);
    const stale = reorderTasks(d, null, [b.value.id, a.value.id], b.value.id);
    expect(stale).toEqual({ ok: true, value: { sectionId: null, orderedIds: [b.value.id] } });
    expect(getSeriesLayout(d, a.value.id)).toEqual({ sectionId: sec.value.id, manualOrder: 0 });
    expect(getSeriesLayout(d, b.value.id)).toEqual({ sectionId: null, manualOrder: 0 });
  });

  it('rolls back reorderTasks atomically when a SQLite failure occurs mid-write and leaves task_days untouched', () => {
    const d = open();
    const t1 = createTaskSeries(d, taskInput({ title: 'A' }));
    const t2 = createTaskSeries(d, taskInput({ title: 'B' }));
    if (!t1.ok || !t2.ok) throw new Error('expected ok');
    const dayCols = (d.prepare('PRAGMA table_info(task_days)').all() as { name: string }[]).map((c) => c.name);
    expect(dayCols).toEqual(['series_id', 'day', 'done', 'minutes', 'difficulty', 'note', 'skipped']);
    d.exec(`CREATE TRIGGER fail_second_layout BEFORE INSERT ON task_series_layout
      WHEN (SELECT COUNT(*) FROM task_series_layout) >= 1 BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    expect(() => reorderTasks(d, null, [t1.value.id, t2.value.id], t1.value.id)).toThrow('boom');
    expect(getSeriesLayout(d, t1.value.id)).toEqual({ sectionId: null, manualOrder: null });
    expect(getSeriesLayout(d, t2.value.id)).toEqual({ sectionId: null, manualOrder: null });
  });
});
