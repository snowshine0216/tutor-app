import { expect, it } from 'vitest';
import { day, task } from './fixtures.test-helper';
import {
  acknowledge, begin, edit, entryFor, failed, flush, minutesValue, overlay, weekDisposition,
} from './saving';

const fresh = () => entryFor(day, task);

it('sends only changed fields, serializes one task day and merges edits made in flight', () => {
  const first = begin(edit(fresh(), { done: true }));
  expect(first.sent).toEqual({ done: true });
  const waiting = edit(edit(first, { minutes: 20 }), { difficulty: 'right' });
  expect(begin(waiting)).toBe(waiting);
  const saved = acknowledge(waiting, { ...task, done: true });
  expect(begin(saved).sent).toEqual({ minutes: 20, difficulty: 'right' });
});

it('keeps a newer value when an older answer arrives', () => {
  const sending = begin(edit(fresh(), { note: '旧' }));
  const waiting = edit(sending, { note: '新' }, 'typing');
  const saved = acknowledge(waiting, { ...task, note: '旧' });
  expect(overlay(saved).note).toBe('新');
  expect(saved.pending).toEqual({ note: '新' });
  expect(begin(saved).sent).toBeUndefined();
  expect(begin(flush(saved)).sent).toEqual({ note: '新' });
});

it('releases typed fields individually, and flush never sends an open composition', () => {
  const writing = edit(edit(fresh(), { minutes: 20 }, 'typing'), { note: 'ni' }, 'composition');
  expect(begin(flush(writing, 'note')).sent).toBeUndefined();
  expect(begin(flush(writing)).sent).toEqual({ minutes: 20 });
  const composed = edit(writing, { note: '你' }, 'typing');
  expect(begin(flush(composed, 'note')).sent).toEqual({ note: '你' });
  expect(begin(flush(composed)).sent).toEqual({ minutes: 20, note: '你' });
});

it('rejects stale week answers across both save boundaries and ignores inactive requests', () => {
  const token = { epoch: 4 };
  expect(weekDisposition(token, token, 4)).toBe('apply');
  expect(weekDisposition(token, token, 5)).toBe('reload');
  expect(weekDisposition({ epoch: 5 }, { epoch: 5 }, 6)).toBe('ignore');
  const during = { epoch: 5 };
  expect(weekDisposition(during, during, 6)).toBe('reload');
  expect(weekDisposition(token, undefined, 6)).toBe('ignore');
});

it.each([0, 400, 500])('keeps failures (%s) visible until retry or the next change succeeds', (code) => {
  const sending = begin(edit(fresh(), { done: true, note: '记住' }));
  const error = failed(sending, code);
  expect(error.status).toBe('failed');
  expect(overlay(error)).toMatchObject({ done: true, note: '记住' });
  expect(begin(error)).toBe(error);
  const retry = begin(flush(error, undefined, true));
  expect(retry.sent).toEqual({ done: true, note: '记住' });
  expect(begin(edit(error, { minutes: 20 }, 'typing')).sent).toEqual({ done: true, note: '记住', minutes: 20 });
  const saved = acknowledge(retry, { ...task, done: true, note: '记住' });
  expect(saved.status).toBe('saved');
  expect(saved.pending).toEqual({});
});

it.each([404, 409])('stops on %s, preserving only an unsaved non-empty note and its card', (code) => {
  const sending = begin(edit(fresh(), { done: true }));
  const missing = failed(edit(sending, { note: '留着' }, 'typing'), code);
  expect(missing.status).toBe('gone-note');
  expect(overlay(missing)).toMatchObject({ done: false, note: '留着' });
  expect(begin(flush(missing, undefined, true))).toBe(missing);
  const gone = failed(edit(sending, { note: '' }), code);
  expect(gone.status).toBe('gone');
  expect(gone.pending).toEqual({});
  expect(begin(flush(gone, undefined, true))).toBe(gone);
});

it('lets another task or another instance of the same task send independently', () => {
  const entries = [fresh(), entryFor(day, { ...task, id: 'two' }), entryFor('2026-12-29', task)];
  expect(entries.map((entry) => begin(edit(entry, { done: true })).sent)).toEqual([
    { done: true }, { done: true }, { done: true },
  ]);
});

it('keeps the successful undo answer even when the day is outside the rule', () => {
  const outside = entryFor('2026-12-27', { ...task, done: true });
  const undo = begin(edit(outside, { done: false }));
  expect(overlay(acknowledge(undo, task))).toEqual(task);
});

it('clears only empty minutes and rejects malformed or out-of-range text', () => {
  expect(['', '1', '600', '020'].map(minutesValue)).toEqual([null, 1, 600, 20]);
  expect([' ', 'x', '-1', '0', '601', '1.5', '2e2', '2\n'].map(minutesValue))
    .toEqual(Array.from({ length: 8 }, () => undefined));
});
