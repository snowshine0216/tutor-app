import { describe, it, expect } from 'vitest';
import { buildServer } from './server';
import { testConfig } from './test-config';
import { openDb } from './store/db';

const deps = (env: Record<string, string> = {}) => ({ config: testConfig(env), db: openDb(':memory:'), brainFor: () => ({ missing: 'X' }), pickBrain: () => ({ missing: 'X' }) });

describe('GET /api/health', () => {
  it('reports ok and provider availability as booleans', async () => {
    const app = await buildServer(deps({ DEEPSEEK_API_KEY: 'sk-secret' }));
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      ok: true,
      providers: {
        deepseek: { available: true },
        qwen: { available: false, missing: 'DASHSCOPE_API_KEY' },
        doubao: { available: false, missing: 'DOUBAO_API_KEY' },
      },
    });
    expect(res.body).not.toContain('sk-secret');
    await app.close();
  });
});

describe('request guard (no login: only this Mac and the tailnet)', () => {
  it('refuses a foreign Host (DNS rebinding) and a foreign Origin (another web page), including WebSocket upgrades', async () => {
    const app = await buildServer(deps());
    const get = (headers: Record<string, string>, url = '/api/health') => app.inject({ method: 'GET', url, headers });
    expect((await get({ host: 'localhost:8787' })).statusCode).toBe(200);
    expect((await get({ host: 'mac.tail1.ts.net', origin: 'https://mac.tail1.ts.net' })).statusCode).toBe(200);
    expect((await get({ host: 'evil.example' })).statusCode).toBe(403);
    expect((await get({ host: 'localhost:8787', origin: 'https://evil.example' })).statusCode).toBe(403);
    const ws = await get({ host: 'localhost:8787', origin: 'https://evil.example', connection: 'upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' }, '/ws/check-talk');
    expect(ws.statusCode).toBe(403);
    await app.close();
  });
  it('lets the public host through on HTTP and WebSocket, and refuses a foreign Host or Origin', { meta: { guards: ['R280.1'] } }, async () => {
    const app = await buildServer({ ...deps(), config: { ...testConfig(), publicHost: 'tutor.example.com' } });
    const get = (headers: Record<string, string>, url = '/api/health') => app.inject({ method: 'GET', url, headers });
    expect((await get({ host: 'tutor.example.com', origin: 'https://tutor.example.com' })).statusCode).toBe(200);
    expect((await get({ host: 'evil.example', origin: 'https://tutor.example.com' })).statusCode).toBe(403);
    expect((await get({ host: 'tutor.example.com', origin: 'http://tutor.example.com' })).statusCode).toBe(403);
    expect((await get({ host: 'tutor.example.com', origin: 'http://localhost:5173' })).statusCode).toBe(403);
    const ok = { host: 'tutor.example.com', origin: 'https://tutor.example.com', connection: 'upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' };
    let accepted = 0;
    const socket = await app.injectWS('/ws/check-talk', { headers: { host: 'tutor.example.com', origin: 'https://tutor.example.com' } }, { onOpen: (ws) => { accepted = ws.readyState; } });
    expect(accepted).toBe(1);
    socket.close();
    expect((await get({ ...ok, origin: 'https://evil.example' }, '/ws/check-talk')).statusCode).toBe(403);
    expect((await get({ ...ok, origin: 'https://mac.tail1.ts.net' }, '/ws/check-talk')).statusCode).toBe(403);
    await app.close();
  });
});
