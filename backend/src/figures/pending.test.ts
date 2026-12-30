import { ON } from '../figures/feature';
// T107 review #7: a reading save that races the crop upload never picks an outstanding or stale crop, and the
// upload for that exact occurrence reconciles the saved attempt transactionally, once.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../brain/reading';
import { listAttempts } from '../memory/attempts';
import { recordTurn } from '../memory/reading';
import { openDb } from '../store/db';
import { recordOccurrences } from './occurrences';
import { FigureError, stageFigure } from './store';
import { png } from './test-images';

const T0 = new Date('2026-12-22T10:00:00Z');
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const rawLesson = { subject: 'math', questions: [{ sentence: 'q1', options: ['2', '4', '6'], kind: 'choose', answer: '4', keywords: [{ word: '正方体', meaning: '六个面都是正方形' }], meaning: '数一数', prompt: '几个？' }] };
const visualLesson = (): KeyedLesson => {
  const lesson: KeyedLesson = { id: 'L1', ...parseLesson(JSON.stringify(rawLesson)) };
  lesson.questions[0].figure = { kind: 'diagram', regions: [{ x: 0, y: 0, w: 0.5, h: 0.5 }] };
  return lesson;
};
const world = () => {
  const db = openDb(':memory:');
  const dir = mkdtempSync(join(tmpdir(), 'tutor-test-pending-'));
  const lesson = visualLesson();
  recordOccurrences(db, 'L1', [{ occ: 1, n: 1, part: '', question: 'q1', visual: true }], at(0));
  const stage = (seed: number, when: Date) => stageFigure(db, dir, { scope: 'L1', occ: 1, bytes: png(seed), mime: 'image/png' }, when);
  const save = (when: Date) => recordTurn(db, { dataDir: dir, feature: ON }, { lesson, recorded: new Map() }, 1, when, undefined);
  const figure = () => listAttempts(db, ON)[0]?.figure;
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
    expect(w.figure()).toEqual({ key: `L1|1||${late.hash}`, available: true, missing: false });
    expect(w.pending()).toBe(0);
    w.stage(8, at(3)); // a later upload for the same occurrence no longer touches the settled attempt
    expect(w.figure()).toMatchObject({ key: `L1|1||${late.hash}` });
  });
  it('T107 review #7: a failed upload leaves the attempt missing and retryable; the retry then links', () => {
    const w = world();
    w.save(at(1));
    expect(() => stageFigure(w.db, w.dir, { scope: 'L1', occ: 1, bytes: Buffer.from('nope'), mime: 'image/png' }, at(2))).toThrow(FigureError);
    expect(w.figure()).toMatchObject({ missing: true });
    expect(w.pending()).toBe(1);
    const retry = w.stage(9, at(3));
    expect(w.figure()).toMatchObject({ key: `L1|1||${retry.hash}`, available: true });
  });
  it('T107 review #7: a crop staged before the occurrence was recorded again is never chosen', { meta: { guards: ['R196.2'] } }, () => {
    const w = world();
    w.stage(5, at(-30)); // an earlier generation of this reading
    recordOccurrences(w.db, 'L1', [{ occ: 1, n: 1, part: '', question: 'q1', visual: true }], at(0));
    w.save(at(1));
    expect(w.figure()).toMatchObject({ available: false, missing: true });
    const fresh = w.stage(6, at(2));
    expect(w.figure()).toMatchObject({ key: `L1|1||${fresh.hash}` });
  });
  it('T107 review #7: a late upload never relinks an attempt that already has its own crop', () => {
    const w = world();
    const first = w.stage(4, at(1));
    w.save(at(2));
    expect(w.figure()).toMatchObject({ key: `L1|1||${first.hash}` });
    w.stage(5, at(3));
    expect(w.figure()).toMatchObject({ key: `L1|1||${first.hash}` });
  });
});
