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
});
