import { describe, expect, it } from 'vitest';
import { forgetDefiniteNotes, rememberOwnNote, settleOwnNotes, takeOwnNotes } from './own-notes';

describe('ownNotes tracking', () => {
  it('keeps at most the newest 5 own notes and omits baseNote and over-limit notes', () => {
    const map = new Map<string, string[]>();
    for (const n of ['n1', 'n2', 'n3', 'n4', 'n5', 'n6']) rememberOwnNote(map, 'k', n);
    expect(takeOwnNotes(map, 'k', '')).toEqual(['n2', 'n3', 'n4', 'n5', 'n6']);
    expect(takeOwnNotes(map, 'k', 'n4')).toEqual(['n2', 'n3', 'n5', 'n6']);
    rememberOwnNote(map, 'k', '字'.repeat(1001));
    expect(takeOwnNotes(map, 'k', '')).toEqual(['n2', 'n3', 'n4', 'n5', 'n6']);
    rememberOwnNote(map, 'k', 'n4');
    expect(takeOwnNotes(map, 'k', '')).toEqual(['n2', 'n3', 'n5', 'n6', 'n4']);
  });

  it('removes confirmed, merged, stale and 404/409 notes while keeping unknown 500 notes', () => {
    const map = new Map<string, string[]>();
    rememberOwnNote(map, 'k', 't1');
    rememberOwnNote(map, 'k', 't2');
    forgetDefiniteNotes(map, 'k', [{ patch: { note: 't1' }, code: 500 }]);
    expect(takeOwnNotes(map, 'k', '')).toEqual(['t1', 't2']);
    forgetDefiniteNotes(map, 'k', [{ patch: { note: 't1' }, code: 409, errorCode: 'too_long' }]);
    expect(takeOwnNotes(map, 'k', '')).toEqual(['t2']);
    settleOwnNotes(map, 'k', [{ patch: { note: 't2' }, task: { id: 'x', note: 't2' } as never }], true, false, false);
    expect(takeOwnNotes(map, 'k', '')).toEqual([]);
  });
});
