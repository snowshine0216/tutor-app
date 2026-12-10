import { describe, it, expect } from 'vitest';
import { photoNext, heldStatus, type Held } from './held';

const ready: Held = { state: 'ready', reply: { ok: true, sheet: { title: 't' } } };

describe('photoNext — a photo the child gave before the tutor asked', () => {
  it('nothing asked, nothing held: offer the photo buttons', () => {
    expect(photoNext(null, null)).toEqual({ do: 'offer' });
  });
  it('tutor asks and a graded photo is held: answer at once', () => {
    expect(photoNext('c1', ready)).toEqual({ do: 'answer', callId: 'c1', reply: ready.reply });
  });
  it('tutor asks while the held photo is still being graded: wait, no second photo prompt', () => {
    expect(photoNext('c1', { state: 'grading' })).toEqual({ do: 'wait' });
  });
  it('tutor asks with nothing held, or the held photo failed: ask for a photo as before', () => {
    expect(photoNext('c1', null)).toEqual({ do: 'ask', callId: 'c1' });
    expect(photoNext('c1', { state: 'failed', reason: 'x' })).toEqual({ do: 'ask', callId: 'c1' });
  });
  it('held but not asked yet: keep it, and keep offering a different photo', () => {
    expect(photoNext(null, ready)).toEqual({ do: 'offer' });
    expect(photoNext(null, { state: 'grading' })).toEqual({ do: 'idle' });
  });
});

describe('heldStatus', () => {
  it('tells her what happens next', () => {
    expect(heldStatus(null)).toBe('');
    expect(heldStatus({ state: 'grading' })).toContain('看');
    expect(heldStatus(ready)).toContain('帮我看看作业');
    expect(heldStatus({ state: 'failed', reason: '照片太模糊' })).toContain('照片太模糊');
  });
});
