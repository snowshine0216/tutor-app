import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runOffsite } from '../../../deploy/src/offsite';
import { execAsync } from '../../../deploy/src/offsite-exec';
import { makeEnv, seedTutorData, startFakeR2, writeSettingsFile } from './offsite-fixture';
import './test-timeout';

const opts = (env: ReturnType<typeof makeEnv>, settingsPath: string, caCert: string, iso = '2026-12-25T03:45:00.000Z') => ({
  settingsPath, dataDir: env.dataDir, stateDir: env.stateDir,
  ageBin: env.ageBin, caCert, requireRootOwner: false, retryDelaySec: 0,
  now: () => new Date(iso), log: () => undefined,
});

const stageEmpty = (stateDir: string): boolean => {
  try { return readdirSync(join(stateDir, 'stage')).length === 0; } catch { return true; }
};

const statusOf = (stateDir: string) => JSON.parse(readFileSync(join(stateDir, 'status.json'), 'utf8'));

describe('offsite faults A and B', () => {
  it('FAIL: lost reply after PUT with bucket lock succeeds via HEAD with one stored object', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      r2.hooks.dropAfterStore = true;
      r2.hooks.refuseOverwrite = true;
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert))).toBe(0);
      expect(r2.requests.filter((r) => r.method === 'PUT')).toHaveLength(1);
      expect(r2.objects.size).toBe(1);
      expect(statusOf(env.stateDir).database).not.toBeNull();
      expect(stageEmpty(env.stateDir)).toBe(true);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('FAIL: lost reply where HEAD reports another length fails with code check', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      r2.hooks.dropAfterStore = true;
      r2.hooks.headLength = 7;
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert))).toBe(1);
      expect(statusOf(env.stateDir)).toMatchObject({ database: null, lastError: { code: 'check' } });
      expect(stageEmpty(env.stateDir)).toBe(true);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('FAIL: retries PUT up to 3 attempts on two 500s when HEAD sees no object', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      r2.hooks.putStatuses = [500, 500];
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert))).toBe(0);
      expect(r2.requests.filter((r) => r.method === 'PUT')).toHaveLength(3);
      expect(r2.objects.size).toBe(1);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('FAIL: clear 403 refusal with no object stops after one PUT', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      r2.hooks.putStatus = 403;
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert))).toBe(1);
      expect(r2.requests.filter((r) => r.method === 'PUT')).toHaveLength(1);
      expect(statusOf(env.stateDir).lastError.code).toBe('upload');
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('FAIL: missing curl and missing age binaries fail cleanly keeping last good record', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert, '2026-12-25T03:45:00.000Z'))).toBe(0);
      const goodAt = '2026-12-25T03:45:00.000Z';
      expect(await runOffsite('database', { ...opts(env, settingsPath, r2.cert), curlBin: join(env.root, 'no-curl') })).toBe(1);
      expect(statusOf(env.stateDir)).toMatchObject({ database: { at: goodAt }, lastError: { code: 'upload' } });
      expect(await runOffsite('database', { ...opts(env, settingsPath, r2.cert), ageBin: join(env.root, 'no-age') })).toBe(1);
      expect(statusOf(env.stateDir)).toMatchObject({ database: { at: goodAt }, lastError: { code: 'encrypt' } });
      expect(stageEmpty(env.stateDir)).toBe(true);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('FAIL: child exiting immediately with large stdin never crashes with EPIPE', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      const fastExit = join(env.root, 'fast-curl');
      writeFileSync(fastExit, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
      const res = await execAsync({ bin: fastExit, args: [], env: { PATH: '/usr/bin:/bin' }, input: 'x'.repeat(512 * 1024), timeoutMs: 5_000 });
      expect(res.status).toBe(1);
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert))).toBe(0);
      expect(await runOffsite('database', { ...opts(env, settingsPath, r2.cert), curlBin: fastExit })).toBe(1);
      expect(statusOf(env.stateDir)).toMatchObject({ database: { at: '2026-12-25T03:45:00.000Z' }, lastError: { code: 'upload' } });
      expect(stageEmpty(env.stateDir)).toBe(true);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });
});
