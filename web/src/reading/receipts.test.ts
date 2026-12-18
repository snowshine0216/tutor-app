import { expect, it } from 'vitest';
import { rememberReceipt } from './receipts';

it('G4 keeps a late help receipt from reopening a solved or manually reviewed question', () => {
  const help = { saved: true, status: 'help', n: 1, failCount: 1, updated: false, question: 'test' } as const;
  const resolved = { ...help, status: 'resolved' } as const;
  const review = { ...help, status: 'review' } as const;
  const other = { ...help, n: 2 };
  const cleared = [help, other, resolved, help].reduce(rememberReceipt, {});
  expect(cleared).toEqual({ 1: resolved, 2: other });
  expect([review, resolved, help].reduce(rememberReceipt, cleared)).toEqual({ 1: review, 2: other });
});
