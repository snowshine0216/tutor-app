import { describe, it, expect } from 'vitest';
import { voiceUrl, parseRelay } from './connection';

describe('voice connection helpers', () => {
  it('uses wss on https (iPad over Tailscale) and ws on http', () => {
    expect(voiceUrl({ protocol: 'https:', host: 'mac.ts.net' })).toBe('wss://mac.ts.net/ws/voice');
    expect(voiceUrl({ protocol: 'http:', host: 'localhost:5173' })).toBe('ws://localhost:5173/ws/voice');
  });
  it('parses relay JSON, null for junk', () => {
    expect(parseRelay('{"type":"ready","sessionId":"s"}')).toEqual({ type: 'ready', sessionId: 's' });
    expect(parseRelay('nope')).toBeNull();
    expect(parseRelay('{"x":1}')).toBeNull();
  });
});
