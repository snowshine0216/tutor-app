import { describe, it, expect } from 'vitest';
import { codeFromPath, parseTracingConfig } from './settings';
import { loadConfig } from '../config';
import { testConfig } from '../test-config';

describe('tracing settings', () => {
  it('OFF: returns undefined when all three PHOENIX_* variables are unset or blank', () => {
    expect(parseTracingConfig({})).toBeUndefined();
    expect(parseTracingConfig({ PHOENIX_URL: '  ', PHOENIX_API_KEY: '', PHOENIX_PROJECT: undefined })).toBeUndefined();
    expect(loadConfig({}).tracing).toBeUndefined();
  });

  it('fails startup naming missing variables and never leaking values when partially set', () => {
    expect(() => parseTracingConfig({ PHOENIX_API_KEY: 'fake-value-1' }))
      .toThrow(/PHOENIX_URL.*PHOENIX_PROJECT/);
    expect(() => parseTracingConfig({ PHOENIX_API_KEY: 'fake-value-1' }))
      .not.toThrow(/fake-value-1/);
    expect(() => parseTracingConfig({ PHOENIX_URL: 'http://127.0.0.1:6006', PHOENIX_PROJECT: 'tutor-dev' }))
      .toThrow(/PHOENIX_API_KEY/);
  });

  it('accepts https:// and http:// loopback URLs and strips trailing slashes', () => {
    const base = { PHOENIX_API_KEY: 'fake-pk-1', PHOENIX_PROJECT: 'tutor-prod_1' };
    expect(parseTracingConfig({ ...base, PHOENIX_URL: 'http://127.0.0.1:6006/' }))
      .toEqual({ url: 'http://127.0.0.1:6006', apiKey: 'fake-pk-1', project: 'tutor-prod_1' });
    expect(parseTracingConfig({ ...base, PHOENIX_URL: 'http://localhost:6006' })?.url).toBe('http://localhost:6006');
    expect(parseTracingConfig({ ...base, PHOENIX_URL: 'http://[::1]:6006/' })?.url).toBe('http://[::1]:6006');
    expect(parseTracingConfig({ ...base, PHOENIX_URL: 'https://phoenix.example.com/sub/' })?.url)
      .toBe('https://phoenix.example.com/sub');
  });

  it('refuses non-loopback http://, non-http schemes, credentials, query strings and fragments without leaking values', () => {
    const base = { PHOENIX_API_KEY: 'fake-pk-1', PHOENIX_PROJECT: 'tutor-dev' };
    const bad = [
      'http://phoenix.example.com',
      'http://192.168.1.5:6006',
      'ftp://127.0.0.1:6006',
      'https://user:pass-secret@phoenix.example.com',
      'https://phoenix.example.com?token=secret-query',
      'https://phoenix.example.com#secret-frag',
      'not-a-url-secret',
    ];
    for (const url of bad) {
      expect(() => parseTracingConfig({ ...base, PHOENIX_URL: url })).toThrow(/PHOENIX_URL/);
      expect(() => parseTracingConfig({ ...base, PHOENIX_URL: url })).not.toThrow(/secret/);
    }
  });

  it('refuses invalid PHOENIX_PROJECT characters without leaking values', () => {
    const base = { PHOENIX_URL: 'http://127.0.0.1:6006', PHOENIX_API_KEY: 'fake-pk-1' };
    for (const project of ['tutor/prod', 'tutor prod', 'tutor.prod', '../secret']) {
      expect(() => parseTracingConfig({ ...base, PHOENIX_PROJECT: project })).toThrow(/PHOENIX_PROJECT/);
      expect(() => parseTracingConfig({ ...base, PHOENIX_PROJECT: project })).not.toThrow(/secret/);
    }
  });

  it('OFF: testConfig ignores PHOENIX_* variables from process.env', () => {
    const prev = { url: process.env.PHOENIX_URL, key: process.env.PHOENIX_API_KEY, project: process.env.PHOENIX_PROJECT };
    process.env.PHOENIX_URL = 'https://phoenix.example.com';
    process.env.PHOENIX_API_KEY = 'fake-env-key';
    process.env.PHOENIX_PROJECT = 'tutor-prod';
    try {
      expect(testConfig().tracing).toBeUndefined();
    } finally {
      if (prev.url === undefined) delete process.env.PHOENIX_URL; else process.env.PHOENIX_URL = prev.url;
      if (prev.key === undefined) delete process.env.PHOENIX_API_KEY; else process.env.PHOENIX_API_KEY = prev.key;
      if (prev.project === undefined) delete process.env.PHOENIX_PROJECT; else process.env.PHOENIX_PROJECT = prev.project;
    }
  });

  it('extracts the 40-hex commit under releases/ or falls back to dev', () => {
    const sha = 'a'.repeat(40);
    expect(codeFromPath(`/opt/tutor/releases/${sha}/backend/src/main.ts`)).toBe(sha);
    expect(codeFromPath(`/opt/tutor/releases/${sha.toUpperCase()}`)).toBe(sha);
    expect(codeFromPath('/opt/tutor/releases/not-a-sha/backend/src/main.ts')).toBe('dev');
    expect(codeFromPath('/Users/dev/tutor-app/backend/src/main.ts')).toBe('dev');
  });
});
