import { ON } from '../figures/feature';
// T107 review #7: a voice or reading save that races the crop upload never picks an outstanding or stale crop, and the
// upload for that exact occurrence reconciles the saved attempt transactionally, once.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../brain/reading';
import { listAttempts, toAttempt } from '../memory/attempts';
import { recordTurn } from '../memory/reading';
import { openDb } from '../store/db';
import { saveWithStaged } from './bind';
import { recordOccurrences } from './occurrences';
import { FigureError, stageFigure } from './store';
import { png } from './test-images';

const T0 = new Date('2026-12-22T10:00:00Z');
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const input = (question: string) => ({ source: 'homework' as const, subject: 'math' as const, skill: 'k', question, student: '2', correct: '4', right: false, err: 'careless', worksheetId: 'w1' });
const world = () => {
  const db = openDb(':memory:');
  const dir = mkdtempSync(join(tmpdir(), 'tutor-test-pending-'));
  recordOccurrences(db, 'w1', [{ occ: 1, n: 1, part: '', question: 'q1', visual: true }], at(0));
  const stage = (seed: number, when: Date) => stageFigure(db, dir, { scope: 'w1', occ: 1, bytes: png(seed), mime: 'image/png' }, when);
  const save = (when: Date, id = 'a0') => saveWithStaged(db, [toAttempt(input('q1'), when, id)], [{ occ: 1, n: 1, part: '' }], when);
  const figure = (id = 'a0') => listAttempts(db, ON).find((a) => a.id === id)?.figure;
  const pending = () => (db.prepare('SELECT count(*) AS n FROM figure_pending').get() as { n: number }).n;
  return { db, dir, stage, save, figure, pending };
};

describe('T107 review #7: a save that races the crop upload', () => {
  it('T107 review #7: a save while the upload is pending is missing, and the completed upload links that attempt exactly once', { meta: { guards: ['R196.1'] } }, () => {
    const w = world();
    w.save(at(1));
    expect(w.figure()).toMatchObject({ available: false, missing: true });
    expect(w.pending()).toBe(1);
    const late = w.stage(7, at(2));
    expect(w.figure()).toEqual({ key: `w1|1||${late.hash}`, available: true, missing: false });
    expect(w.pending()).toBe(0);
    w.stage(8, at(3)); // a later upload for the same occurrence no longer touches the settled attempt
    expect(w.figure()).toMatchObject({ key: `w1|1||${late.hash}` });
  });
  it('T107 review #7: a failed upload leaves the attempt missing and retryable; the retry then links', () => {
    const w = world();
    w.save(at(1));
    expect(() => stageFigure(w.db, w.dir, { scope: 'w1', occ: 1, bytes: Buffer.from('nope'), mime: 'image/png' }, at(2))).toThrow(FigureError);
    expect(w.figure()).toMatchObject({ missing: true });
    expect(w.pending()).toBe(1);
    const retry = w.stage(9, at(3));
    expect(w.figure()).toMatchObject({ key: `w1|1||${retry.hash}`, available: true });
  });
  it('T107 review #7: a crop staged before the occurrence was recorded again is never chosen', { meta: { guards: ['R196.2'] } }, () => {
    const w = world();
    w.stage(5, at(-30)); // an earlier generation of this worksheet
    recordOccurrences(w.db, 'w1', [{ occ: 1, n: 1, part: '', question: 'q1', visual: true }], at(0));
    w.save(at(1));
    expect(w.figure()).toMatchObject({ available: false, missing: true });
    const fresh = w.stage(6, at(2));
    expect(w.figure()).toMatchObject({ key: `w1|1||${fresh.hash}` });
  });
  it('T107 review #7: a late upload never relinks an attempt that already has its own crop', () => {
    const w = world();
    const first = w.stage(4, at(1));
    w.save(at(2));
    expect(w.figure()).toMatchObject({ key: `w1|1||${first.hash}` });
    w.stage(5, at(3));
    expect(w.figure()).toMatchObject({ key: `w1|1||${first.hash}` });
  });
});

describe('T107 review #7: a reading answer that races the crop upload', () => {
  it('T107 review #7: a reading save while the diagram uploads is missing, and the upload then links that attempt without another turn', () => {
    const w = world();
    const raw = { subject: 'math', questions: [{ sentence: 'q1', options: ['2', '4', '6'], kind: 'choose', answer: '4', keywords: [{ word: '正方体', meaning: '六个面都是正方形' }], meaning: '数一数', prompt: '几个？' }] };
    const lesson: KeyedLesson = { id: 'L1', ...parseLesson(JSON.stringify(raw)) };
    lesson.questions[0].figure = { kind: 'diagram', regions: [{ x: 0, y: 0, w: 0.5, h: 0.5 }] };
    recordOccurrences(w.db, 'L1', [{ occ: 1, n: 1, part: '', question: 'q1', visual: true }], at(0));
    recordTurn(w.db, { dataDir: w.dir, feature: ON }, { lesson, turns: [], recorded: new Map(), solved: new Map() }, 1, { kind: 'help' }, at(1), undefined);
    expect(listAttempts(w.db, ON)[0].figure).toMatchObject({ available: false, missing: true });
    const late = stageFigure(w.db, w.dir, { scope: 'L1', occ: 1, bytes: png(2), mime: 'image/png' }, at(2));
    expect(listAttempts(w.db, ON)[0].figure).toMatchObject({ available: true, key: `L1|1||${late.hash}` });
    expect(w.pending()).toBe(0);
  });
});
