import { describe, it, expect } from 'vitest';
import { allowedRequest } from './guard';

describe('allowedRequest — no login, so only this Mac and the tailnet may talk to the API', () => {
  it('accepts the Mac itself, the Vite dev proxy and the tailscale serve name', () => {
    expect(allowedRequest({ host: 'localhost:8787' })).toBe(true);
    expect(allowedRequest({ host: '127.0.0.1:8787', origin: 'http://localhost:5173' })).toBe(true);
    expect(allowedRequest({ host: '[::1]:8787' })).toBe(true);
    expect(allowedRequest({ host: 'mac.tail0000.ts.net', origin: 'https://mac.tail0000.ts.net' })).toBe(true);
  });
  it('rejects DNS rebinding: a foreign Host name pointed at 127.0.0.1', () => {
    expect(allowedRequest({ host: 'evil.example:8787' })).toBe(false);
    expect(allowedRequest({ host: undefined })).toBe(false);
  });
  it('rejects cross-site requests and WebSockets from another page (browsers send its Origin)', { meta: { guards: ['R16.1'] } }, () => {
    expect(allowedRequest({ host: 'localhost:8787', origin: 'https://evil.example' })).toBe(false);
    expect(allowedRequest({ host: 'localhost:8787', origin: 'null' })).toBe(false);
    expect(allowedRequest({ host: 'localhost:8787', origin: 'https://ts.net.evil.example' })).toBe(false);
  });
  it('accepts the exact public host for Host, ignoring case, and no suffix or subdomain', () => {
    const pub = 'tutor.example.com';
    expect(allowedRequest({ host: 'Tutor.Example.COM' }, pub)).toBe(true);
    expect(allowedRequest({ host: 'tutor.example.com:443' }, pub)).toBe(true);
    expect(allowedRequest({ host: 'other.example.com' }, pub)).toBe(false);
    expect(allowedRequest({ host: 'evil.tutor.example.com' }, pub)).toBe(false);
    expect(allowedRequest({ host: 'tutor.example.com.evil.example' }, pub)).toBe(false);
  });
  it('requires https Origin on the public host and still allows loopback and .ts.net', () => {
    const pub = 'tutor.example.com';
    expect(allowedRequest({ host: 'tutor.example.com', origin: 'https://tutor.example.com' }, pub)).toBe(true);
    expect(allowedRequest({ host: 'tutor.example.com', origin: 'http://tutor.example.com' }, pub)).toBe(false);
    expect(allowedRequest({ host: 'localhost:8787', origin: 'http://localhost:5173' }, pub)).toBe(true);
    expect(allowedRequest({ host: 'mac.tail0000.ts.net', origin: 'https://mac.tail0000.ts.net' }, pub)).toBe(true);
    expect(allowedRequest({ host: 'tutor.example.com', origin: 'https://evil.example' }, pub)).toBe(false);
  });
  it('keeps today\'s Host and Origin rules when the public host is unset', () => {
    expect(allowedRequest({ host: 'tutor.example.com' })).toBe(false);
    expect(allowedRequest({ host: 'localhost:8787', origin: 'http://tutor.example.com' })).toBe(false);
  });
  it('accepts only the exact HTTPS Origin when Host is public', { meta: { guards: ['R295.6'] } }, () => {
    const host = 'tutor.example.com';
    const denied = ['http://localhost:5173', 'https://mac.tail0000.ts.net', 'https://tutor.example.com:444', 'https://tutor.example.com/path'];
    expect(denied.map((origin) => allowedRequest({ host, origin }, host))).toEqual(denied.map(() => false));
    expect(allowedRequest({ host, origin: 'https://tutor.example.com' }, host)).toBe(true);
    expect(allowedRequest({ host: 'localhost', origin: denied[0] }, host)).toBe(true);
  });
});
