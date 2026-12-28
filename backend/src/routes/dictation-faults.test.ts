import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { KEY_VARS } from '../config';
import { qwenSpeechProvider } from '../dictation/speech';
import { recordUsage } from '../usage/ledger';
import { makeDictationApp, okBrain, speechStub, wavBase64 } from './dictation-test-helpers';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

type World = Awaited<ReturnType<typeof makeDictationApp>>;
const dictate = (s: World) =>
  s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(1) } });

const speechFailure = (message: string) => ({
  id: 'qwen', model: 'qwen3-asr-flash',
  listen: async () => { throw new Error(message); },
});

it('keeps raw speech failures out of ledger rows and server logs', { meta: { guards: ['R383.11'] } }, async () => {
  const privateEcho = 'speech_fixture_secret_sentence';
  const logChunks: string[] = [];
  const consoleLog = (['error', 'warn', 'log', 'info', 'debug'] as const)
    .map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
  const s = await makeDictationApp({ speech: () => speechFailure(privateEcho), logChunks });
  try {
    expect((await dictate(s)).statusCode).toBe(502);
    const rows = s.db.prepare('SELECT * FROM usage').all();
    expect(rows).toMatchObject([{ ok: 0, error: 'speech_failed' }]);
    expect(JSON.stringify(rows)).not.toContain(privateEcho);
    expect(logChunks.join('')).toContain('/api/dictation');
    expect(logChunks.join('')).not.toContain(privateEcho);
    expect(JSON.stringify(consoleLog.flatMap((spy) => spy.mock.calls))).not.toContain(privateEcho);
  } finally { await s.close(); }
});

const folderContents = (dir: string) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .map((entry) => {
    const path = join(entry.parentPath, entry.name);
    return [path, entry.isFile() ? readFileSync(path) : null] as const;
  })
  .sort(([a], [b]) => a.localeCompare(b));

it('leaves the data folder byte-for-byte unchanged after success and failure', { meta: { guards: ['R383.12'] } }, async () => {
  for (const [speech, status] of [[speechStub('今天去公园'), 200], [speechFailure('private echo'), 502]] as const) {
    const s = await makeDictationApp({ speech: () => speech });
    try {
      await s.app.ready();
      const before = folderContents(s.dataDir);
      expect((await dictate(s)).statusCode).toBe(status);
      expect(folderContents(s.dataDir)).toEqual(before);
    } finally { await s.close(); }
  }
});

it('blocks replay of a private brain row even when it has a prompt', { meta: { guards: ['R383.13'] } }, async () => {
  const calls = vi.fn();
  const s = await makeDictationApp({ brain: okBrain('unused', calls) });
  try {
    recordUsage(s.db, {
      ts: 1, kind: 'brain', provider: 'qwen', model: 'qwen3.8-flash', purpose: 'dictation-fix',
      cost: 0, currency: 'CNY', ok: true, meta: { private: true, prompt: 'fixture prompt' },
    });
    const row = s.db.prepare('SELECT id FROM usage').get();
    const url = `/api/trace/${row?.id}`;
    expect((await s.app.inject(url)).json().hasPrompt).toBe(false);
    expect((await s.app.inject({ method: 'POST', url: `${url}/replay` })).statusCode).toBe(410);
    expect(calls).not.toHaveBeenCalled();
  } finally { await s.close(); }
});

it('makes one speech request and records a failed speech row without calling correction', { meta: { guards: ['R383.14'] } }, async () => {
  const fetch = vi.fn(async () => new Response('provider failure', { status: 500 }));
  const correction = vi.fn();
  const s = await makeDictationApp({
    speech: () => qwenSpeechProvider({ apiKey: 'fixture', fetch }), brain: okBrain('unused', correction),
  });
  try {
    expect((await dictate(s)).statusCode).toBe(502);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(correction).not.toHaveBeenCalled();
    expect(s.db.prepare('SELECT purpose, ok, error FROM usage').all())
      .toEqual([{ purpose: 'dictation', ok: 0, error: 'speech_http_500' }]);
  } finally { await s.close(); }
});

it('returns heard text when the correction key is missing', { meta: { guards: ['R383.15'] } }, async () => {
  const s = await makeDictationApp({
    speech: () => speechStub('今天去公圆'), brain: { missing: KEY_VARS.qwen },
  });
  try {
    const res = await dictate(s);
    expect([res.statusCode, res.json()]).toEqual([200, { heard: '今天去公圆', text: '今天去公圆', corrected: false }]);
    expect(s.db.prepare('SELECT purpose FROM usage').all()).toEqual([{ purpose: 'dictation' }]);
  } finally { await s.close(); }
});

it('names DASHSCOPE_API_KEY in the default speech configuration error', { meta: { guards: ['R383.16'] } }, async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const s = await makeDictationApp({});
  try {
    const res = await dictate(s);
    expect([res.statusCode, res.json()]).toEqual([503, { code: 'provider_unavailable', missing: 'DASHSCOPE_API_KEY' }]);
    expect(fetch).not.toHaveBeenCalled();
  } finally { await s.close(); }
});

it('uses DASHSCOPE_BASE_URL for a default speech provider request', { meta: { guards: ['R383.17'] } }, async () => {
  const fetch = vi.fn(async () => Response.json({ choices: [{ message: { content: '今天去公园' } }] }));
  vi.stubGlobal('fetch', fetch);
  const env = { [KEY_VARS.qwen]: 'fixture', DASHSCOPE_BASE_URL: 'https://speech.example.invalid/custom/' };
  const s = await makeDictationApp({ env });
  try {
    expect((await dictate(s)).statusCode).toBe(200);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('https://speech.example.invalid/custom/chat/completions', expect.anything());
  } finally { await s.close(); }
});
