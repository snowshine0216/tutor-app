import { expect, it } from 'vitest';
import type { ReadingMistake } from '../api';
import { confirmedReview, receiptLabel, rememberReceipt } from './receipts';

it('G4 keeps a late help receipt from reopening a solved or manually reviewed question', { meta: { guards: ['R150.4'] } }, () => {
  const help = { saved: true, status: 'help', n: 1, failCount: 1, updated: false, question: 'test' } as const;
  const resolved = { ...help, status: 'resolved' } as const;
  const review = { ...help, status: 'review' } as const;
  const other = { ...help, n: 2 };
  const cleared = [help, other, resolved, help].reduce(rememberReceipt, {});
  expect(cleared).toEqual({ 1: resolved, 2: other });
  expect([review, resolved, help].reduce(rememberReceipt, cleared)).toEqual({ 1: review, 2: other });
});

const base = { saved: true, status: 'help', n: 1, failCount: 2, updated: false, question: 'test' } as const;

it('reading.receipt.source: the formatter names the saver from status alone, never from updated', () => {
  expect(receiptLabel({ ...base, status: 'review' })).toBe('已手动加入学习情况');
  expect(receiptLabel({ ...base, status: 'review', updated: true })).toBe('已手动加入学习情况');
  for (const status of ['help', 'wrong'] as const) {
    expect(receiptLabel({ ...base, status })).toBe('已自动加入学习情况');
    expect(receiptLabel({ ...base, status, updated: true })).toBe('已自动加入学习情况');
  }
  expect(receiptLabel({ ...base, status: 'resolved' })).toBeNull();
  expect(receiptLabel(undefined)).toBeNull();
  expect(receiptLabel({ ...base, status: undefined })).toBeNull();
});

it('reading.receipt.source: a remounted view of the per-question history keeps manual and ignores a late help', () => {
  const review = { ...base, status: 'review' } as const;
  const history = ([{ ...base, status: 'wrong' }, review, base] as const).reduce(rememberReceipt, {} as Record<number, ReadingMistake>);
  expect(receiptLabel(history[1])).toBe('已手动加入学习情况'); // 上一步 → 下一题 reads the same history
  const other = [{ ...base, n: 2 }, review].reduce(rememberReceipt, {});
  expect(Object.keys(other)).toEqual(['1', '2']);
});

it('reading.receipt.source: only a receipt for the requested lesson and question confirms a manual save', () => {
  const ok = { saved: true, id: 'L', mistake: { ...base, status: 'review' } } as const;
  expect(confirmedReview(ok, 'L', 1, 'test')).toEqual(ok.mistake);
  expect(confirmedReview({ ...ok, saved: false }, 'L', 1, 'test')).toBeNull();
  expect(confirmedReview({ saved: true, id: 'L' }, 'L', 1, 'test')).toBeNull(); // receipt-less
  expect(confirmedReview(ok, 'other', 1, 'test')).toBeNull(); // another lesson
  expect(confirmedReview(ok, 'L', 2, 'test')).toBeNull(); // another question
  expect(confirmedReview(ok, 'L', 1, 'else')).toBeNull();
  expect(confirmedReview({ ...ok, mistake: { ...base, status: 'help' } }, 'L', 1, 'test')).toBeNull();
});
