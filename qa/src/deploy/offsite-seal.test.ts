import { describe, expect, it } from 'vitest';
import { chmodSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runOffsite } from '../../../deploy/src/offsite';
import { escapeCurlValue, buildCurlConfig } from '../../../deploy/src/offsite-upload';
import { readOffsiteSettings } from '../../../deploy/src/offsite-settings';
import { makeEnv, seedTutorData, startFakeR2, TEST_KEY_ID, TEST_RECIPIENT, TEST_SECRET, writeSettingsFile } from './offsite-fixture';
import './test-timeout';

const optsFor = (env: ReturnType<typeof makeEnv>, settingsPath: string, caCert: string, logs: string[]) => ({
  settingsPath, dataDir: env.dataDir, stateDir: env.stateDir,
  ageBin: env.ageBin, caCert, requireRootOwner: false, retryDelaySec: 0,
  now: () => new Date('2026-12-25T03:45:00.000Z'),
  log: (line: string) => logs.push(line),
});

const expectRefused = (dir: string, value: string): void => {
  const file = writeSettingsFile(dir, { OFFSITE_RECIPIENT: value });
  let msg = '';
  try { readOffsiteSettings(file, { requireRootOwner: false }); }
  catch (err) { msg = err instanceof Error ? err.message : String(err); }
  expect(msg).toMatch(/OFFSITE_RECIPIENT/);
  expect(msg).not.toContain(value);
};

describe('offsite SEAL and SECRET', () => {
  it('SEAL: sends only encrypted bytes and removes unencrypted staging files before upload', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    let stageDuringPut: string[] = [];
    try {
      seedTutorData(env.dataDir);
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      r2.hooks.onPutStart = () => {
        stageDuringPut = readdirSync(join(env.stateDir, 'stage')).flatMap((d) => readdirSync(join(env.stateDir, 'stage', d)));
      };
      expect(await runOffsite('database', optsFor(env, settingsPath, r2.cert, []))).toBe(0);
      expect(stageDuringPut.every((name) => name.endsWith('.age'))).toBe(true);
      const uploaded = [...r2.objects.values()][0]!.bytes;
      expect(uploaded.subarray(0, 9).toString()).toBe('FAKEAGE1:');
      expect(uploaded.includes(Buffer.from('SQLite format 3'))).toBe(false);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('SEAL: refuses a private age key on the server', () => {
    const env = makeEnv();
    try {
      const p = writeSettingsFile(env.root, { OFFSITE_RECIPIENT: 'AGE-SECRET-KEY-1QQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQ' });
      expect(() => readOffsiteSettings(p, { requireRootOwner: false })).toThrow(/private key|OFFSITE_RECIPIENT/i);
    } finally { env.cleanup(); }
  });

  it('SEAL: accepts classic and post-quantum public keys and refuses cut-off or private ones', async () => {
    const pq = `age1pq1${'q'.repeat(1952)}`;
    const r2 = await startFakeR2();
    const env = makeEnv();
    const ageArgs: string[][] = [];
    try {
      seedTutorData(env.dataDir);
      expect(readOffsiteSettings(writeSettingsFile(env.root, { OFFSITE_RECIPIENT: TEST_RECIPIENT }), { requireRootOwner: false })).toMatchObject({ kind: 'ok', settings: { recipient: TEST_RECIPIENT } });
      for (const bad of [`age1pq1${'q'.repeat(1951)}`, `age1pq1${'q'.repeat(1953)}`, `AGE-SECRET-KEY-PQ-1${'Q'.repeat(40)}`]) expectRefused(env.root, bad);
      const pqFile = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint, OFFSITE_RECIPIENT: pq });
      expect(readOffsiteSettings(pqFile, { requireRootOwner: false })).toMatchObject({ kind: 'ok', settings: { recipient: pq } });
      const code = await runOffsite('database', { ...optsFor(env, pqFile, r2.cert, []), onSpawn: (cmd, args) => { if (cmd === env.ageBin) ageArgs.push([...args]); } });
      expect(code).toBe(0);
      expect(ageArgs).toHaveLength(1);
      expect(ageArgs[0]![ageArgs[0]!.indexOf('-r') + 1]).toBe(pq);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('SEAL: refuses symlink, non-https endpoint, group/world perms, and line breaks in settings', () => {
    const env = makeEnv();
    try {
      const real = writeSettingsFile(env.root);
      const link = join(env.root, 'link.env');
      symlinkSync(real, link);
      expect(() => readOffsiteSettings(link, { requireRootOwner: false })).toThrow(/OFFSITE_ENV|symlink/i);
      chmodSync(real, 0o640);
      expect(() => readOffsiteSettings(real, { requireRootOwner: false })).toThrow(/permission/i);
      const httpFile = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: 'http://127.0.0.1:80' });
      expect(() => readOffsiteSettings(httpFile, { requireRootOwner: false })).toThrow(/OFFSITE_ENDPOINT/);
      expect(() => escapeCurlValue('bad\nvalue')).toThrow(/line break/i);
      expect(() => escapeCurlValue('bad\rvalue')).toThrow(/line break/i);
    } finally { env.cleanup(); }
  });

  it('SECRET: quotes and backslashes survive curl stdin config and never leak into args, logs or record', async () => {
    const r2 = await startFakeR2(TEST_SECRET);
    const env = makeEnv();
    const logs: string[] = [];
    const seenArgs: string[][] = [];
    try {
      seedTutorData(env.dataDir);
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint, OFFSITE_KEY_SECRET: TEST_SECRET });
      const cfg = buildCurlConfig({ keyId: TEST_KEY_ID, keySecret: TEST_SECRET, url: `${r2.endpoint}/b/k`, contentMd5: 'abc==' });
      expect([cfg.includes('\\"'), cfg.includes('\\\\')]).toEqual([true, true]);
      expect(await runOffsite('database', { ...optsFor(env, settingsPath, r2.cert, logs), onSpawn: (cmd, args) => seenArgs.push([cmd, ...args]) })).toBe(0);
      const all = [logs.join('\n'), readFileSync(join(env.stateDir, 'status.json'), 'utf8'), JSON.stringify(seenArgs)].join('\n');
      for (const secret of [TEST_SECRET, TEST_KEY_ID, r2.endpoint]) expect(all).not.toContain(secret);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('SECRET: error messages never leak secret, response body, data filename or endpoint', async () => {
    const r2 = await startFakeR2(TEST_SECRET);
    const env = makeEnv();
    const logs: string[] = [];
    try {
      seedTutorData(env.dataDir);
      writeFileSync(join(env.dataDir, 'trace', 'secret-name-xyz.jpg'), 'img');
      r2.hooks.putStatus = 500;
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint, OFFSITE_KEY_SECRET: TEST_SECRET });
      const code = await runOffsite('database', optsFor(env, settingsPath, r2.cert, logs));
      expect(code).toBe(1);
      const joined = `${logs.join('\n')}\n${readFileSync(join(env.stateDir, 'status.json'), 'utf8')}`;
      expect(joined).not.toContain(TEST_SECRET);
      expect(joined).not.toContain('SECRET_BODY_LEAK');
      expect(joined).not.toContain('secret-name-xyz');
      expect(joined).not.toContain(r2.endpoint);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });
});
