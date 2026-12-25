import { describe, it, expect } from 'vitest';
import { collectSecrets, redactValue } from './redact';
import { loadConfig } from '../config';

const fullCfg = () => loadConfig({
  DEEPSEEK_API_KEY: 'fake-ds-1', DASHSCOPE_API_KEY: 'fake-qw-1', DOUBAO_API_KEY: 'fake-db-1',
  PHOENIX_URL: 'http://127.0.0.1:6006', PHOENIX_API_KEY: 'fake-px-4', PHOENIX_PROJECT: 'tutor-dev',
});

describe('tracing redaction', () => {
  it('SECRET: replaces every configured provider and Phoenix key of at least 8 chars everywhere in a span', () => {
    const span = {
      status_message: 'auth failed for fake-px-4 and fake-ds-1',
      attributes: { 'input.value': 'fake-qw-1', 'output.value': 'fake-db-1', metadata: { nested: ['fake-px-4'] } },
    };
    const out = redactValue(span, collectSecrets(fullCfg()));
    const text = JSON.stringify(out);
    ['fake-ds-1', 'fake-qw-1', 'fake-db-1', 'fake-px-4'].forEach((s) => expect(text).not.toContain(s));
    expect(out.status_message).toBe('auth failed for [redacted] and [redacted]');
    expect(out.attributes.metadata.nested).toEqual(['[redacted]']);
  });

  it('SECRET: ignores keys shorter than 8 characters and redacts longer overlapping secrets first', () => {
    const cfg = loadConfig({ DEEPSEEK_API_KEY: 'short7!', DASHSCOPE_API_KEY: 'fake-key-1', DOUBAO_API_KEY: 'fake-key-1-long' });
    const secrets = collectSecrets(cfg);
    expect(secrets).toEqual(['fake-key-1-long', 'fake-key-1']);
    expect(redactValue('short7! and fake-key-1-long and fake-key-1', secrets)).toBe('short7! and [redacted] and [redacted]');
  });

  it('replaces lone UTF-16 surrogates with well-formed replacement chars after redaction', () => {
    const out = redactValue({ text: 'ok\uD83D', tail: '\uDE00', nested: ['fake-px-4\uD83D'] }, ['fake-px-4']);
    expect(out).toEqual({ text: 'ok\uFFFD', tail: '\uFFFD', nested: ['[redacted]\uFFFD'] });
    expect(redactValue('half\uD83D', [])).toBe('half\uFFFD');
  });
});
