import { describe, expect, it } from 'vitest';
import { blurSends, confirmSave, failSave, startSave, type FieldSave } from './field-save';

const start = <T,>(confirmed: T): FieldSave<T> => ({ confirmed, unconfirmed: false });

describe('settings field save retry', () => {
  it('SAVE: after a failed or unanswered save the next blur always sends until one save is confirmed', { meta: { guards: ['R364.36'] } }, () => {
    const lostReply = failSave(startSave(start(7), 9), 9);
    expect(blurSends(lostReply, 7)).toBe(true);

    const first = startSave(start(7), 9);
    const second = startSave(first, 10);
    const olderConfirmed = confirmSave(second, 9, 9);
    const newerFailed = failSave(olderConfirmed, 10);
    expect(newerFailed.confirmed).toBe(9);
    expect(blurSends(newerFailed, 7)).toBe(true);
    expect(blurSends(confirmSave(startSave(start(7), 9), 9, 9), 9)).toBe(false);
  });
});
