import { describe, expect, it } from 'vitest';
import { mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runOffsite } from '../../../deploy/src/offsite';
import { makeEnv, seedTutorData, startFakeR2, writeSettingsFile, writeStandInAge } from './offsite-fixture';
import './test-timeout';

const opts = (env: ReturnType<typeof makeEnv>, settingsPath: string, caCert: string, iso = '2026-12-25T03:45:00.000Z') => ({
  settingsPath, dataDir: env.dataDir, stateDir: env.stateDir,
  ageBin: env.ageBin, caCert, requireRootOwner: false, retryDelaySec: 0,
  now: () => new Date(iso), log: () => undefined,
});

const stageEmpty = (stateDir: string): boolean => {
  const dir = join(stateDir, 'stage');
  try { return readdirSync(dir).length === 0; } catch { return true; }
};

const checkHttpFailures = async (r2: Awaited<ReturnType<typeof startFakeR2>>, env: ReturnType<typeof makeEnv>, settingsPath: string, goodAt: string) => {
  for (const code of [403, 500, 302]) {
    r2.hooks.putStatus = code;
    r2.hooks.putLocation = 'https://127.0.0.1/redirected';
    expect(await runOffsite('database', opts(env, settingsPath, r2.cert, '2026-12-26T04:00:00.000Z'))).toBe(1);
    const status = JSON.parse(readFileSync(join(env.stateDir, 'status.json'), 'utf8'));
    expect(status.database.at).toBe(goodAt);
    expect(status.lastError.code).toBe('upload');
    expect(stageEmpty(env.stateDir)).toBe(true);
  }
};

describe('offsite FAIL', () => {
  it('FAIL: missing, empty, symlink or corrupt database fails cleanly and keeps staging empty', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert))).toBe(1);
      const db = join(env.dataDir, 'tutor.sqlite');
      writeFileSync(db, '');
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert))).toBe(1);
      writeFileSync(db, 'not a sqlite file');
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert))).toBe(1);
      seedTutorData(join(env.root, 'real'));
      rmSync(db);
      symlinkSync(join(env.root, 'real', 'tutor.sqlite'), db);
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert))).toBe(1);
      expect(stageEmpty(env.stateDir)).toBe(true);
      expect(JSON.parse(readFileSync(join(env.stateDir, 'status.json'), 'utf8')).lastError.code).toBe('source');
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('FAIL: missing or empty trace folder is an error, never an empty archive', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      expect(await runOffsite('photos', opts(env, settingsPath, r2.cert))).toBe(1);
      mkdirSync(join(env.dataDir, 'trace'), { recursive: true });
      expect(await runOffsite('photos', opts(env, settingsPath, r2.cert))).toBe(1);
      expect(r2.requests).toEqual([]);
      expect(stageEmpty(env.stateDir)).toBe(true);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('FAIL: encrypt failure, HTTP 403, HTTP 500, and redirect keep last good record and clear staging', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      const goodAt = '2026-12-25T03:45:00.000Z';
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert, goodAt))).toBe(0);
      mkdirSync(join(env.root, 'bad'), { recursive: true });
      const badAge = writeStandInAge(join(env.root, 'bad'), { fail: true });
      expect(await runOffsite('database', { ...opts(env, settingsPath, r2.cert, '2026-12-26T03:45:00.000Z'), ageBin: badAge })).toBe(1);
      expect(JSON.parse(readFileSync(join(env.stateDir, 'status.json'), 'utf8'))).toMatchObject({ database: { at: goodAt }, lastError: { code: 'encrypt' } });
      await checkHttpFailures(r2, env, settingsPath, goodAt);
      r2.hooks.putStatus = 200;
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert, '2026-12-26T05:00:00.000Z'))).toBe(0);
      expect(JSON.parse(readFileSync(join(env.stateDir, 'status.json'), 'utf8')).lastError).toBeNull();
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('FAIL: refuses concurrent live run while taking over stale lock and never touching deploy lock', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      writeFileSync(join(env.stateDir, 'lock'), '9999\n');
      const busy = await runOffsite('database', { ...opts(env, settingsPath, r2.cert), alive: (pid) => pid === 9999 });
      expect(busy).toBe(1);
      const deployLock = join(env.root, 'deploy-lock');
      writeFileSync(deployLock, '1234\n');
      const ok = await runOffsite('database', { ...opts(env, settingsPath, r2.cert), alive: () => false });
      expect(ok).toBe(0);
      expect(readFileSync(deployLock, 'utf8')).toBe('1234\n');
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('FAIL: refuses symlink inside trace folder and replaces damaged status.json', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      const outside = join(env.root, 'outside.jpg');
      writeFileSync(outside, 'secret');
      symlinkSync(outside, join(env.dataDir, 'trace', 'bad-link.jpg'));
      writeFileSync(join(env.stateDir, 'status.json'), '{not-json');
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      expect(await runOffsite('photos', opts(env, settingsPath, r2.cert))).toBe(1);
      const status = JSON.parse(readFileSync(join(env.stateDir, 'status.json'), 'utf8'));
      expect(status.schema).toBe(1);
      expect(status.lastError.code).toBe('source');
      expect(stageEmpty(env.stateDir)).toBe(true);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('FAIL: cleans staging when aborted mid-run by signal', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      const controller = new AbortController();
      r2.hooks.onPutStart = () => controller.abort();
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      const code = await runOffsite('database', { ...opts(env, settingsPath, r2.cert), signal: controller.signal });
      expect(code).toBe(1);
      expect(stageEmpty(env.stateDir)).toBe(true);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });
});
