import { expect, it } from 'vitest';
import type { ReadingMistake } from '../api';
import { confirmedReview, receiptLabel, rememberReceipt } from './receipts';

const review: ReadingMistake = { saved: true, status: 'review', n: 1, failCount: 2, updated: false, question: 'test' };
const bad = (status: string) => ({ ...review, status }) as unknown as ReadingMistake;

it('G4 keeps a late non-review receipt from overwriting a manually reviewed question', { meta: { guards: ['R150.4'] } }, () => {
  const other: ReadingMistake = { ...review, n: 2 };
  const saved = [review, other].reduce(rememberReceipt, {});
  expect(saved).toEqual({ 1: review, 2: other });
  expect([bad('help'), bad('resolved'), bad('wrong')].reduce(rememberReceipt, saved)).toEqual(saved);
});

it('reading.receipt.source: the formatter names the saver from status alone, never from updated', () => {
  expect(receiptLabel(review)).toBe('已手动加入学习情况');
  expect(receiptLabel({ ...review, updated: true })).toBe('已手动加入学习情况');
  expect(receiptLabel(bad('help'))).toBeNull();
  expect(receiptLabel(bad('wrong'))).toBeNull();
  expect(receiptLabel(bad('resolved'))).toBeNull();
  expect(receiptLabel(undefined)).toBeNull();
});

it('reading.receipt.source: a remounted view of the per-question history keeps manual and ignores other values', () => {
  const history = [review, bad('help')].reduce(rememberReceipt, {} as Record<number, ReadingMistake>);
  expect(receiptLabel(history[1])).toBe('已手动加入学习情况'); // 上一步 → 下一题 reads the same history
  const other = [{ ...review, n: 2 }, review].reduce(rememberReceipt, {});
  expect(Object.keys(other)).toEqual(['1', '2']);
});

it('reading.receipt.source: only a receipt for the requested lesson and question confirms a manual save', () => {
  const ok = { saved: true, id: 'L', mistake: review } as const;
  expect(confirmedReview(ok, 'L', 1, 'test')).toEqual(ok.mistake);
  expect(confirmedReview({ ...ok, saved: false }, 'L', 1, 'test')).toBeNull();
  expect(confirmedReview({ saved: true, id: 'L' }, 'L', 1, 'test')).toBeNull(); // receipt-less
  expect(confirmedReview(ok, 'other', 1, 'test')).toBeNull(); // another lesson
  expect(confirmedReview(ok, 'L', 2, 'test')).toBeNull(); // another question
  expect(confirmedReview(ok, 'L', 1, 'else')).toBeNull();
  expect(confirmedReview({ ...ok, mistake: bad('help') }, 'L', 1, 'test')).toBeNull();
});
