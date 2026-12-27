import { describe, it, expect } from 'vitest';
import { loadConfig, providerStatus } from './config';

it('enables follow-up only for trimmed 1 or case-insensitive true', { meta: { guards: ['R368.1'] } }, () => {
  const enabled = (value: string | undefined) => loadConfig({ TUTOR_FOLLOWUP_ENABLED: value }).followupEnabled;
  const off = [undefined, '', '0', 'false', 'yes', 'on', ' ', '11', '01', 'true x'];
  const on = ['1', ' 1 ', 'true', ' TrUe\t'];
  expect(off.map(enabled)).toEqual(off.map(() => false));
  expect(on.map(enabled)).toEqual(on.map(() => true));
});

describe('loadConfig', () => {
  it('FIGURES_ENABLED off: a missing or non-explicit value is off; only 1 or true turns it on', () => {
    expect(loadConfig({}).figuresEnabled).toBe(false);
    ['', '0', 'false', 'yes', 'on', ' '].forEach((v) => expect(loadConfig({ FIGURES_ENABLED: v }).figuresEnabled).toBe(false));
    ['1', 'true', 'TRUE', ' 1 '].forEach((v) => expect(loadConfig({ FIGURES_ENABLED: v }).figuresEnabled).toBe(true));
  });
  it('marks providers available when their key is set', () => {
    const cfg = loadConfig({ DEEPSEEK_API_KEY: 'sk-x', DASHSCOPE_API_KEY: 'dk', DOUBAO_API_KEY: 'vk' });
    expect(providerStatus(cfg)).toEqual({
      deepseek: { available: true }, qwen: { available: true }, doubao: { available: true },
    });
  });
  it('names the missing env variable instead of crashing', () => {
    const cfg = loadConfig({ DEEPSEEK_API_KEY: '  ' });
    expect(providerStatus(cfg).deepseek).toEqual({ available: false, missing: 'DEEPSEEK_API_KEY' });
    expect(providerStatus(cfg).doubao).toEqual({ available: false, missing: 'DOUBAO_API_KEY' });
  });
  it('never exposes key values in the status', () => {
    const cfg = loadConfig({ DEEPSEEK_API_KEY: 'sk-secret' });
    expect(JSON.stringify(providerStatus(cfg))).not.toContain('sk-secret');
  });
  it('reads an optional DashScope base URL override', () => {
    expect(loadConfig({ DASHSCOPE_BASE_URL: 'https://ws1.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1' }).dashscopeBaseUrl)
      .toBe('https://ws1.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1');
  });
  it('defaults port and data dir', () => {
    const cfg = loadConfig({});
    expect(cfg.port).toBe(8787);
    expect(cfg.dataDir).toMatch(/backend\/data$/);
  });
  it('listens on localhost only unless HOST says otherwise (tailscale serve proxies from localhost)', () => {
    expect(loadConfig({}).host).toBe('127.0.0.1');
    expect(loadConfig({ HOST: '0.0.0.0' }).host).toBe('0.0.0.0');
    expect(loadConfig({ HOST: '  ' }).host).toBe('127.0.0.1');
  });
  it('leaves the public host unset when TUTOR_PUBLIC_HOST is missing or blank', () => {
    expect(loadConfig({}).publicHost).toBeUndefined();
    expect(loadConfig({ TUTOR_PUBLIC_HOST: '' }).publicHost).toBeUndefined();
    expect(loadConfig({ TUTOR_PUBLIC_HOST: '  ' }).publicHost).toBeUndefined();
  });
  it('reads one public host and keeps listening on 127.0.0.1', () => {
    const cfg = loadConfig({ TUTOR_PUBLIC_HOST: ' Tutor.Example.COM ' });
    expect(cfg.publicHost).toBe('tutor.example.com');
    expect(cfg.host).toBe('127.0.0.1');
  });
  it('stops the start when TUTOR_PUBLIC_HOST has a scheme, port, path, space, wildcard or no dot', () => {
    const bad = ['https://tutor.example.com', 'tutor.example.com:443', 'tutor.example.com/app', 'tutor example.com', '*.example.com', 'localhost'];
    bad.forEach((v) => expect(() => loadConfig({ TUTOR_PUBLIC_HOST: v })).toThrow(/TUTOR_PUBLIC_HOST/));
  });
});
