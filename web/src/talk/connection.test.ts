import { describe, it, expect } from 'vitest';
import { voicePath, voiceUrl, parseRelay } from './connection';

describe('voice connection helpers', () => {
  it('uses wss on https (iPad over Tailscale) and ws on http', () => {
    expect(voiceUrl({ protocol: 'https:', host: 'mac.ts.net' })).toBe('wss://mac.ts.net/ws/voice');
    expect(voiceUrl({ protocol: 'http:', host: 'localhost:5173' })).toBe('ws://localhost:5173/ws/voice');
  });
  it('D70: a 拍照读题 chat names its reading and the question on screen', { meta: { guards: ['R75.2', 'R126.4'] } }, () => {
    expect(voicePath()).toBe('');
    expect(voicePath('r 1')).toBe('?reading=r%201');
    expect(voicePath('r1', 2)).toBe('?reading=r1&q=2');
    expect(voicePath('r1', 2, true)).toBe('?reading=r1&q=2&auto=1');
    expect(voicePath('r1', 2, true, [2, 3, 1])).toBe('?reading=r1&q=2&auto=1&order=2,3,1');
    expect(voicePath('r1', 2, true, [1, 2, 3])).toBe('?reading=r1&q=2&auto=1');
  });
  it('parses relay JSON, null for junk', () => {
    expect(parseRelay('{"type":"ready","sessionId":"s"}')).toEqual({ type: 'ready', sessionId: 's' });
    expect(parseRelay('nope')).toBeNull();
    expect(parseRelay('{"x":1}')).toBeNull();
  });
});
