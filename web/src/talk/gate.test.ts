import { describe, it, expect } from 'vitest';
import { shouldSend } from './gate';

describe('mic gate', () => {
  it('sends while not muted; while the tutor plays only if barge-in is on', () => {
    expect(shouldSend({ muted: false, playing: false, bargeIn: false })).toBe(true);
    expect(shouldSend({ muted: false, playing: true, bargeIn: true })).toBe(true);
    expect(shouldSend({ muted: false, playing: true, bargeIn: false })).toBe(false);
    expect(shouldSend({ muted: true, playing: false, bargeIn: true })).toBe(false);
  });
});
