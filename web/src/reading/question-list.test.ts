import { describe, expect, it } from 'vitest';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import {
  buildQuestionRows,
  compareLabelNums,
  hasQuestionList,
  initialListView,
  initialStepIndex,
  labelNumbers,
  markSeenIn,
  previewText,
  restoreWholePage,
  wholePageBackup,
  type SavedWholePage,
} from './question-list';
import { emptyBindings, handOver, reduceBindings, slotKey, type Bindings, type Slot } from '../figure/binding';
import type { VisualOccurrence } from '@tutor/shared';

const q = (n: number, more: Partial<LessonQuestion> = {}): LessonQuestion => ({
  n, sentence: `Question ${n}?`, meaning: `隐藏中文 ${n}`, prompt: '想想看', keywords: [], options: [], ...more,
});
const lesson = (questions: LessonQuestion[], more: Partial<Lesson> = {}): Lesson => ({
  id: 'l-1', subject: 'english', questions, ...more,
});

const backupFixture = () => {
  const originalPhoto = { dataUrl: 'data:image/jpeg;base64,orig', mime: 'image/jpeg' };
  const closeupPhoto = { dataUrl: 'data:image/jpeg;base64,close', mime: 'image/jpeg' };
  const origLesson = lesson([q(1)], { id: 'orig', skipped: ['2'] });
  const closeLesson = lesson([q(2)], { id: 'close' });
  const origFigures = { scope: 'orig', slots: { '1': { occ: 1, part: '', status: 'staged' as const, ref: 'r1', token: 1 } } };
  const before = { 'read.photo': originalPhoto, 'read.lesson': origLesson, 'read.focus': '1', 'read.figures': origFigures, 'read.seen': { orig: [1] } };
  return { originalPhoto, closeupPhoto, origLesson, closeLesson, origFigures, before };
};

const stagingRestoreFixture = () => {
  const region = { x: 0.1, y: 0.1, w: 0.4, h: 0.3 };
  const occ: VisualOccurrence = { occ: 1, n: 1, part: '', figure: { kind: 'diagram', regions: [region] } };
  const origPhoto = { dataUrl: 'data:image/jpeg;base64,orig', mime: 'image/jpeg' };
  const origLesson = lesson([q(1)], { id: 'orig', skipped: ['2'] });
  const closeLesson = lesson([q(2)], { id: 'close' });
  let figs: Bindings = reduceBindings(emptyBindings, { type: 'scope', scope: 'orig', occurrences: [occ] });
  figs = reduceBindings(figs, { type: 'start', key: slotKey(1), token: 1, region });
  const doneSlot = { occ: 2, part: '', status: 'staged' as const, ref: 'r-done', token: 2 };
  const noRegionStaging = { occ: 3, part: '', status: 'staging' as const, token: 3 };
  const withAll: Bindings = { scope: 'orig', slots: { ...figs.slots, '2': doneSlot, '3': noRegionStaging } };
  const backup = wholePageBackup({ 'read.photo': origPhoto, 'read.lesson': origLesson, 'read.focus': '', 'read.figures': withAll })!;
  const onCloseup = {
    'read.photo': origPhoto, 'read.lesson': closeLesson, 'read.focus': '2', 'read.wholePage': backup,
    'read.figures': reduceBindings(withAll, { type: 'scope', scope: 'close', occurrences: [] }),
  };
  return { withAll, doneSlot, backup, onCloseup };
};

const verifyReupload = (restoredFigs: Bindings) => {
  const uploads: number[] = [];
  handOver(restoredFigs, 'orig', new WeakSet<Slot>(), (slot, r) => {
    uploads.push(slot.occ);
    const next = reduceBindings(restoredFigs, { type: 'start', key: slotKey(slot.occ), token: 9, region: r });
    expect(reduceBindings(next, { type: 'done', key: slotKey(slot.occ), token: 9, ref: 'r-new' }).slots['1'].status).toBe('staged');
    expect(reduceBindings(next, { type: 'done', key: slotKey(slot.occ), token: 1, ref: 'r-old' }).slots['1'].status).toBe('staging');
  });
  expect(uploads).toEqual([1]);
};

describe('question-list pure rules', () => {
  it('parses and compares paper numbers including sub-questions and non-numbered labels', () => {
    expect(labelNumbers('2(1)')).toEqual([2, 1]);
    expect(labelNumbers('2（10）')).toEqual([2, 10]);
    expect(labelNumbers('第 12 题')).toEqual([12]);
    expect(labelNumbers('附加题')).toEqual([]);
    expect(compareLabelNums([2, 1], [2, 2])).toBeLessThan(0);
    expect(compareLabelNums([2], [2, 1])).toBeLessThan(0);
    expect(compareLabelNums([10], [2])).toBeGreaterThan(0);
    expect(compareLabelNums([], [1])).toBeGreaterThan(0);
    expect(compareLabelNums([1], [])).toBeLessThan(0);
    expect(compareLabelNums([], [])).toBe(0);
  });

  it('places skipped labels between neighbours, keeps duplicates, and puts non-numbers last', { meta: { guards: ['R406.2'] } }, () => {
    const data = lesson([q(1, { label: '1' }), q(2, { label: '2(2)' }), q(3, { label: '3' }), q(4, { label: '5' })], { skipped: ['4', '2(1)', '附加题', '4', '3'] });
    const rows = buildQuestionRows(data);
    expect(rows.map((r) => (r.kind === 'skipped' ? `skip:${r.label}` : `q:${r.label}`))).toEqual([
      'q:1', 'skip:2(1)', 'q:2(2)', 'q:3', 'skip:3', 'skip:4', 'skip:4', 'q:5', 'skip:附加题',
    ]);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it('keeps readable questions in paper order even when labels are out of order', { meta: { guards: ['R406.3'] } }, () => {
    const data = lesson([q(1, { label: '1' }), q(2, { label: '5' }), q(3, { label: '3' })], { skipped: ['4', '2'] });
    const rows = buildQuestionRows(data);
    expect(rows.filter((r) => r.kind === 'question').map((r) => r.label)).toEqual(['1', '5', '3']);
    expect(rows.filter((r) => r.kind === 'skipped').map((r) => r.label)).toEqual(['2', '4']);
  });

  it('trims shared stems only on neighbouring parts of one question and never returns empty', { meta: { guards: ['R406.4'] } }, () => {
    const p1 = q(1, { label: '2(1)', sentence: 'Look at the picture. Which one is a cat?' });
    const p2 = q(2, { label: '2(2)', sentence: 'Look at the picture. Which one is a dog?' });
    expect([previewText(p1, undefined, p2), previewText(p2, p1, undefined)]).toEqual(['…cat?', '…dog?']);
    const c1 = q(1, { label: '3（1）', sentence: '小明有5个苹果，吃了2个，还剩几个？' });
    const c2 = q(2, { label: '3（2）', sentence: '小明有5个苹果，又买了3个，现在有几个？' });
    expect([previewText(c1, undefined, c2), previewText(c2, c1, undefined)]).toEqual(['…吃了2个，还剩几个？', '…又买了3个，现在有几个？']);
    const w1 = q(1, { label: '4(1)', sentence: 'Choose the red apple.' });
    const w2 = q(2, { label: '4(2)', sentence: 'Choose the red ant.' });
    expect([previewText(w1, undefined, w2), previewText(w2, w1, undefined)]).toEqual(['…apple.', '…ant.']);
    const same1 = q(1, { label: '5(1)', sentence: 'Read and choose.' });
    expect(previewText(same1, undefined, q(2, { label: '5(2)', sentence: 'Read and choose.' }))).toBe('Read and choose.');
    expect(previewText(q(1, { label: '1', sentence: 'Look at the picture. A' }), undefined, q(2, { label: '2', sentence: 'Look at the picture. B' }))).toBe('Look at the picture. A');
    expect(previewText(q(3, { label: '6', sentence: '   ', options: [] }))).toBe('第 6 题');
  });

  it('chooses initial view for focus, single readable question, and list cases', { meta: { guards: ['R406.5'] } }, () => {
    const one = lesson([q(1, { label: '1' })]);
    expect(hasQuestionList(one)).toBe(false);
    expect(initialListView(one, '')).toEqual({ hasList: false, startInList: false, focusStep: 0, focusRowKey: 'q:0' });
    const oneSkip = lesson([q(1, { label: '1' })], { skipped: ['2'] });
    expect([hasQuestionList(oneSkip), initialListView(oneSkip, '').startInList]).toEqual([true, true]);
    expect(initialListView(oneSkip, '1')).toMatchObject({ hasList: true, startInList: false, focusStep: 0 });
    const multi = lesson([q(1, { label: '1' }), q(2, { label: '2(1)' }), q(3, { label: '2(2)' })], { points: [{ text: 'box', explain: 'e' }] });
    expect(initialListView(multi, '')).toEqual({ hasList: true, startInList: true, focusStep: 0, focusRowKey: null });
    expect(initialListView(multi, '2(2)')).toEqual({ hasList: true, startInList: false, focusStep: 1, focusRowKey: 'q:2' });
    expect(initialListView(multi, '99')).toEqual({ hasList: true, startInList: true, focusStep: 0, focusRowKey: null });
    const skippedPart = lesson([q(1, { label: '1' }), q(2, { label: '2(1)' })], { skipped: ['2(2)'] });
    expect(initialListView(skippedPart, '2(2)')).toEqual({ hasList: true, startInList: true, focusStep: 0, focusRowKey: null });
    expect(initialListView(skippedPart, '2')).toEqual({ hasList: true, startInList: false, focusStep: 0, focusRowKey: 'q:1' });
    expect([initialStepIndex(multi, '2(2)'), initialStepIndex(multi, ''), initialStepIndex({ ...multi, subject: 'math' }, '2(2)')]).toEqual([1, 0, 0]);
    const notesSkipped = lesson([], { points: [{ text: 'p', explain: 'e' }], skipped: ['3', '1'] });
    expect(buildQuestionRows(notesSkipped).map((r) => r.label)).toEqual(['1', '3']);
  });

  it('tracks seen questions per lesson id without mutation', { meta: { guards: ['R406.6'] } }, () => {
    const start: Record<string, number[]> = { other: [1] };
    const first = markSeenIn(start, 'a', 2);
    expect(first).toEqual({ other: [1], a: [2] });
    expect(start).toEqual({ other: [1] });
    expect(markSeenIn(first, 'a', 2)).toBe(first);
    expect(markSeenIn(first, 'a', 5)).toEqual({ other: [1], a: [2, 5] });
  });

  it('keeps the original whole page across a second retake and restores atomically', { meta: { guards: ['R406.7'] } }, () => {
    const f = backupFixture();
    const backup = wholePageBackup(f.before) as SavedWholePage;
    expect(backup).toEqual({ photo: f.originalPhoto, lesson: f.origLesson, focus: '1', figures: f.origFigures });
    const onCloseup = {
      'read.photo': f.closeupPhoto, 'read.lesson': f.closeLesson, 'read.focus': '2',
      'read.figures': emptyBindings, 'read.seen': { orig: [1], close: [2] }, 'read.wholePage': backup,
    };
    expect(wholePageBackup(onCloseup)).toBe(backup);
    const restored = restoreWholePage(onCloseup, backup);
    expect([restored['read.photo'], restored['read.lesson'], restored['read.focus'], restored['read.figures'], restored['read.wholePage']])
      .toEqual([f.originalPhoto, f.origLesson, '1', f.origFigures, null]);
    expect(restored['read.seen']).toEqual({ orig: [1], close: [2] });
  });

  it('never leaks meaning or answer fields in built rows', () => {
    const rows = buildQuestionRows(lesson([q(1, { meaning: 'SECRET_MEANING' }), q(2, { meaning: 'OTHER_SECRET' })]));
    expect(JSON.stringify(rows)).not.toContain('SECRET_MEANING');
    expect(JSON.stringify(rows)).not.toContain('OTHER_SECRET');
  });

  it('re-uploads a staging picture after restore via reducer and handOver, uses a finished live result, and keeps finished slots', { meta: { guards: ['R406.23'] } }, () => {
    const { withAll, doneSlot, backup, onCloseup } = stagingRestoreFixture();
    const restoredFigs = restoreWholePage(onCloseup, backup)['read.figures'] as Bindings;
    expect([restoredFigs.slots['1'].status, restoredFigs.slots['2'], restoredFigs.slots['3'].status]).toEqual(['proposed', doneSlot, 'failed']);
    verifyReupload(restoredFigs);
    const liveDone = reduceBindings(withAll, { type: 'done', key: slotKey(1), token: 1, ref: 'r-live' });
    expect((restoreWholePage({ ...onCloseup, 'read.figures': liveDone }, backup)['read.figures'] as Bindings).slots['1'])
      .toMatchObject({ status: 'staged', ref: 'r-live' });
  });
});
