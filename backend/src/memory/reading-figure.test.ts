import { ON } from '../figures/feature';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../brain/reading';
import { saveWithStaged } from '../figures/bind';
import { recordOccurrences } from '../figures/occurrences';
import { stageFigure } from '../figures/store';
import { png } from '../figures/test-images';
import { openDb } from '../store/db';
import { listAttempts, toAttempt } from './attempts';
import { attemptHistory as historyOf } from './history';
import { recordTurn as record } from './reading';

// These are the figures-ON tests: the figure store and the figure history view are passed explicitly (FIGURES_ENABLED).
const FIGURES = { dataDir: mkdtempSync(join(tmpdir(), 'tutor-test-rf-store-')) };
const recordTurn = (db: Parameters<typeof record>[0], page: Parameters<typeof record>[2], n: number, event: Parameters<typeof record>[4], now?: Date, ref?: Parameters<typeof record>[6]) =>
  record(db, { ...FIGURES, feature: ON }, page, n, event, now, ref);
const attemptHistory = (...[all, f, p]: Parameters<typeof historyOf>) => historyOf(all, f, p, true);

const sentence = '数一数，有几个正方体？';
const lessonOf = (id: string): KeyedLesson => ({ id, ...parseLesson(JSON.stringify({ subject: 'math', questions: [{ sentence, options: ['2', '4', '6'], kind: 'choose', answer: '4', keywords: [{ word: '正方体', meaning: '六个面都是正方形' }], meaning: '数一数', prompt: '几个？' }] })) });
const setup = () => ({ db: openDb(':memory:'), dir: mkdtempSync(join(tmpdir(), 'tutor-test-rf-')) });
const stage = (s: ReturnType<typeof setup>, scope: string, n: number, seed: number) =>
  stageFigure(s.db, s.dir, { scope, occ: n, bytes: png(seed), mime: 'image/png' }, new Date());
const page = (lesson: KeyedLesson) => ({ lesson, turns: [], recorded: new Map<number, string>(), solved: new Map<number, string>() });

describe('figure.attach: reading saves', () => {
  it('figure.attach: an explicit ref binds to the question; a foreign-scope ref is rejected and nothing is written', () => {
    const s = setup();
    const mine = stage(s, 'lesson-a', 1, 1);
    const foreign = stage(s, 'lesson-b', 1, 2);
    expect(() => recordTurn(s.db, page(lessonOf('lesson-a')), 1, { kind: 'review' }, new Date(), foreign.id)).toThrow(expect.objectContaining({ code: 'figure_scope_mismatch' }));
    expect(listAttempts(s.db, ON)).toEqual([]);
    expect(recordTurn(s.db, page(lessonOf('lesson-a')), 1, { kind: 'review' }, new Date(), mine.id)).toMatchObject({ saved: true });
    expect(listAttempts(s.db, ON)[0].figure).toEqual({ key: `lesson-a|1||${mine.hash}`, available: true, missing: false });
  });
  it('figure.history: two lessons with the same stem and different figures stay two history rows', () => {
    const s = setup();
    const a = stage(s, 'lesson-a', 1, 1);
    const b = stage(s, 'lesson-b', 1, 2);
    recordTurn(s.db, page(lessonOf('lesson-a')), 1, { kind: 'review' }, new Date('2026-12-10'), a.id);
    recordTurn(s.db, page(lessonOf('lesson-b')), 1, { kind: 'review' }, new Date('2026-12-11'), b.id);
    const rows = attemptHistory(listAttempts(s.db, ON), {}, { page: 1, size: 20 }).rows;
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.figure?.url)).size).toBe(2);
  });
  it('figure.attach: both completion orders end with one attempt bound to its own crop (crop first, or crop after the save)', () => {
    const s = setup();
    const first = stage(s, 'lesson-a', 1, 1); // crop ready before the save
    recordTurn(s.db, page(lessonOf('lesson-a')), 1, { kind: 'review' });
    const late = page(lessonOf('lesson-b')); // save first, crop finishes uploading afterwards
    recordTurn(s.db, late, 1, { kind: 'review' });
    expect(listAttempts(s.db, ON).filter((r) => r.figure)).toHaveLength(1);
    const second = stage(s, 'lesson-b', 1, 2);
    recordTurn(s.db, late, 1, { kind: 'help' }); // a later turn on the same question attaches it
    const rows = listAttempts(s.db, ON);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.figure?.key).sort()).toEqual([`lesson-a|1||${first.hash}`, `lesson-b|1||${second.hash}`]);
  });
  it('figure.attach: a question with no staged crop is saved text-only and never borrows a neighbour\'s', () => {
    const s = setup();
    stage(s, 'lesson-a', 2, 1); // a crop for question 2 of the same lesson
    recordTurn(s.db, page(lessonOf('lesson-a')), 1, { kind: 'review' });
    expect(listAttempts(s.db, ON)[0].figure).toBeUndefined();
  });
});

describe('figure.attach: a known visual question with an unavailable figure is recorded as missing', () => {
  it('figure.attach: a reading save with an explicit missing marker records {missing:true}, never an ordinary text row', { meta: { guards: ['R186.1'] } }, () => {
    const s = setup();
    recordTurn(s.db, page(lessonOf('lesson-a')), 1, { kind: 'review' }, new Date(), { missing: true });
    expect(listAttempts(s.db, ON)[0].figure).toEqual({ key: 'lesson-a|1||', available: false, missing: true, at: { scope: 'lesson-a', occ: 1 } });
    expect(attemptHistory(listAttempts(s.db, ON), {}, { page: 1, size: 20 }).rows[0].figure).toEqual({ available: false, missing: true, occurrence: { scope: 'lesson-a', occ: 1 } });
  });
  it('figure.attach: a missing-marker save never borrows a crop staged for the same question', { meta: { guards: ['R186.2'] } }, () => {
    const s = setup();
    stage(s, 'lesson-a', 1, 1);
    recordTurn(s.db, page(lessonOf('lesson-a')), 1, { kind: 'review' }, new Date(), { missing: true });
    expect(listAttempts(s.db, ON)[0].figure?.missing).toBe(true);
  });
  it('figure.attach: a voice reading save of a question the photo call knew to be visual records missing when no crop is staged, and a later crop attaches', { meta: { guards: ['R186.3'] } }, () => {
    const s = setup();
    const visual = lessonOf('lesson-v');
    visual.questions[0].figure = { kind: 'diagram', regions: [{ x: 0, y: 0, w: 0.5, h: 0.5 }] };
    const p = page(visual);
    recordTurn(s.db, p, 1, { kind: 'help' });
    expect(listAttempts(s.db, ON)[0].figure).toMatchObject({ available: false, missing: true });
    const late = stage(s, 'lesson-v', 1, 3);
    recordTurn(s.db, p, 1, { kind: 'help' });
    expect(listAttempts(s.db, ON)[0].figure).toEqual({ key: `lesson-v|1||${late.hash}`, available: true, missing: false });
  });
  it('figure.attach: a voice homework save marks a visual occurrence without a staged crop as missing; a text occurrence stays text-only', { meta: { guards: ['R186.4'] } }, () => {
    const s = setup();
    const input = (question: string) => ({ source: 'homework' as const, subject: 'math' as const, skill: 'k', question, student: '2', correct: '4', right: false, err: 'careless', worksheetId: 'w1' });
    const list = ['q1', 'q2'].map((q, i) => toAttempt(input(q), new Date(), `a${i}`));
    recordOccurrences(s.db, 'w1', [{ occ: 1, n: 1, part: '', question: 'q1', visual: true }, { occ: 2, n: 2, part: '', question: 'q2' }]); // the server's own record decides visual, not the item
    saveWithStaged(s.db, list, [{ occ: 1, n: 1, part: '' }, { occ: 2, n: 2, part: '' }], new Date());
    const byId = new Map(listAttempts(s.db, ON).map((r) => [r.id, r.figure]));
    expect(byId.get('a0')).toEqual({ key: 'w1|1||', available: false, missing: true, at: { scope: 'w1', occ: 1 } });
    expect(byId.get('a1')).toBeUndefined();
  });
});

describe('figure.attach: voice homework saves bind by worksheet and exact occurrence', () => {
  it('figure.attach: only an exactly matching staged crop is linked; other items stay text-only', () => {
    const s = setup();
    const one = stage(s, 'w1', 1, 1);
    stage(s, 'w1', 3, 2);
    const input = (question: string) => ({ source: 'homework' as const, subject: 'math' as const, skill: 'k', question, student: '2', correct: '4', right: false, err: 'careless', worksheetId: 'w1' });
    const list = ['q1', 'q2', 'q3'].map((q, i) => toAttempt(input(q), new Date(), `a${i}`));
    recordOccurrences(s.db, 'w1', [1, 2, 3].map((n) => ({ occ: n, n, part: '', question: `q${n}` })), new Date(0));
    saveWithStaged(s.db, list, [{ occ: 1, n: 1, part: '' }, { occ: 2, n: 2, part: '' }, undefined], new Date());
    const byId = new Map(listAttempts(s.db, ON).map((r) => [r.id, r.figure]));
    expect(byId.get('a0')).toEqual({ key: `w1|1||${one.hash}`, available: true, missing: false });
    expect(byId.get('a1')).toBeUndefined(); // n=2 has no crop: never borrows n=1 or n=3
    expect(byId.get('a2')).toBeUndefined(); // no occurrence known: never guessed
  });
});

describe('T107 review #6: a voice save carries the same question check as an explicit ref', () => {
  it('T107 review #6: a voice attempt whose question is not one the server recorded for that occurrence is rejected and writes nothing', { meta: { guards: ['R195.3'] } }, () => {
    const s = setup();
    stage(s, 'w1', 1, 1);
    recordOccurrences(s.db, 'w1', [{ occ: 1, n: 1, part: '', question: 'q1' }, { occ: 2, n: 2, part: '', question: 'q2' }], new Date(0));
    const swapped = toAttempt({ source: 'homework', subject: 'math', skill: 'k', question: 'q2', student: '2', correct: '4', right: false, err: 'careless', worksheetId: 'w1' }, new Date(), 'a0');
    expect(() => saveWithStaged(s.db, [swapped], [{ occ: 1, n: 1, part: '' }], new Date())).toThrow(expect.objectContaining({ code: 'figure_occurrence_mismatch' }));
    expect(listAttempts(s.db, ON)).toEqual([]);
  });
});

describe('figure.history: the stable source photo identity', () => {
  const sourced = (id: string, source: string): KeyedLesson => ({ ...lessonOf(id), source });
  it('T107 review #5: recognising the identical photo twice and reviewing the same diagram twice refreshes one history row', { meta: { guards: ['R190.1'] } }, () => {
    const s = setup();
    const a = stage(s, 'L1', 1, 1);
    const b = stage(s, 'L2', 1, 1); // the same pixels staged under the second lesson id
    recordTurn(s.db, page(sourced('L1', 'photo-abc')), 1, { kind: 'review' }, new Date('2026-12-10'), a.id);
    recordTurn(s.db, page(sourced('L2', 'photo-abc')), 1, { kind: 'review' }, new Date('2026-12-11'), b.id);
    const rows = listAttempts(s.db, ON);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ failCount: 2, ts: new Date('2026-12-11').getTime(), figure: { key: `photo-abc|1||${a.hash}` } });
    expect(attemptHistory(rows, {}, { page: 1, size: 20 }).rows).toHaveLength(1);
  });
  it('T107 review #5 control: two different photos with the same stem and different figures stay two rows, and a missing figure of the same photo is the same item', { meta: { guards: ['R190.2'] } }, () => {
    const s = setup();
    recordTurn(s.db, page(sourced('L1', 'photo-abc')), 1, { kind: 'review' }, new Date('2026-12-10'), stage(s, 'L1', 1, 1).id);
    recordTurn(s.db, page(sourced('L2', 'photo-xyz')), 1, { kind: 'review' }, new Date('2026-12-11'), stage(s, 'L2', 1, 2).id);
    expect(listAttempts(s.db, ON)).toHaveLength(2);
    recordTurn(s.db, page(sourced('L3', 'photo-abc')), 1, { kind: 'review' }, new Date('2026-12-12'), { missing: true });
    expect(listAttempts(s.db, ON)).toHaveLength(2); // the same occurrence of the same photo, figure missing: the same item
  });
});
