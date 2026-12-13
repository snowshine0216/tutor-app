import { describe, it, expect } from 'vitest';
import { photoNext, heldStatus } from './held';

// F6 (R62): a graded photo is sent at once and starts a new conversation; nothing is held for a later check_homework.
describe('photoNext — the photo buttons during a chat', () => {
  it('nothing asked, nothing grading: offer the photo buttons', () => {
    expect(photoNext(null, null)).toEqual({ do: 'offer' });
  });
  it('tutor asks while a photo is still being graded: wait, no second photo prompt', () => {
    expect(photoNext('c1', { state: 'grading' })).toEqual({ do: 'wait' });
  });
  it('tutor asks with nothing grading, or the last photo failed: ask for a photo', () => {
    expect(photoNext('c1', null)).toEqual({ do: 'ask', callId: 'c1' });
    expect(photoNext('c1', { state: 'failed', reason: 'x' })).toEqual({ do: 'ask', callId: 'c1' });
  });
  it('grading and not asked: no buttons until it is done', () => {
    expect(photoNext(null, { state: 'grading' })).toEqual({ do: 'idle' });
  });
});

describe('heldStatus', () => {
  it('tells her what happens next', () => {
    expect(heldStatus(null)).toBe('');
    expect(heldStatus({ state: 'grading' })).toContain('看');
    expect(heldStatus({ state: 'failed', reason: '照片太模糊' })).toContain('照片太模糊');
  });
});
