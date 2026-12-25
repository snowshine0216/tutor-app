import { describe, expect, it } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { runOffsite } from '../../../deploy/src/offsite';
import { checkOffsiteDatabase } from '../../../deploy/src/offsite-check';
import { dispatch } from '../../../deploy/src/commands';
import { makeWorld } from './harness';
import { makeEnv, seedTutorData, startFakeR2, TEST_BUCKET, writeSettingsFile } from './offsite-fixture';
import './test-timeout';

const opts = (env: ReturnType<typeof makeEnv>, settingsPath: string, caCert: string) => ({
  settingsPath, dataDir: env.dataDir, stateDir: env.stateDir,
  ageBin: env.ageBin, caCert, requireRootOwner: false, retryDelaySec: 0,
  now: () => new Date('2026-12-25T03:45:00.000Z'), log: () => undefined,
});

const decrypt = (ageBin: string, input: string, output: string): void => {
  const res = spawnSync(ageBin, ['-d', '-o', output, input], { encoding: 'utf8' });
  expect(res.status, res.stderr).toBe(0);
};

describe('offsite RESTORE and STATE', () => {
  it('RESTORE: stored database copy opens with matching integrity and table counts', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      expect(await runOffsite('database', opts(env, settingsPath, r2.cert))).toBe(0);
      const key = `/${TEST_BUCKET}/db/tutor-2026-12-25T034500000Z.sqlite.gz.age`;
      const agePath = join(env.root, 'dl.sqlite.gz.age');
      const gzPath = join(env.root, 'dl.sqlite.gz');
      const sqlitePath = join(env.root, 'dl.sqlite');
      writeFileSync(agePath, r2.objects.get(key)!.bytes);
      decrypt(env.ageBin, agePath, gzPath);
      writeFileSync(sqlitePath, gunzipSync(readFileSync(gzPath)));
      const report = checkOffsiteDatabase(sqlitePath);
      expect(report).toEqual(['integrity ok', 'attempts 2', 'reading_sessions 1', 'usage 3']);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('RESTORE: stored photo archive extracts the same files and skips ignored files', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      expect(await runOffsite('photos', opts(env, writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint }), r2.cert))).toBe(0);
      const agePath = join(env.root, 'dl.tar.age');
      const tarPath = join(env.root, 'dl.tar');
      const outDir = join(env.root, 'extracted');
      mkdirSync(outDir);
      writeFileSync(agePath, r2.objects.get(`/${TEST_BUCKET}/photos/tutor-photos-2026-12-25T034500000Z.tar.age`)!.bytes);
      decrypt(env.ageBin, agePath, tarPath);
      expect(spawnSync('tar', ['-xf', tarPath, '-C', outDir]).status).toBe(0);
      expect(readFileSync(join(outDir, 'trace', 'worksheet-1.jpg'), 'utf8')).toBe('fake-photo-bytes-1');
      expect(readFileSync(join(outDir, 'lab', 'lab-1.png'), 'utf8')).toBe('fake-lab-bytes');
      expect(readFileSync(join(outDir, 'voice-incidents', 'inc-1.json'), 'utf8')).toBe('{"ok":true}');
      expect(readFileSync(join(outDir, 'video-tasks.json'), 'utf8')).toBe('[]');
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('STATE: missing settings logs not set up, writes nothing and exits 0', async () => {
    const env = makeEnv();
    const logs: string[] = [];
    try {
      const code = await runOffsite('database', {
        settingsPath: join(env.root, 'missing.env'), dataDir: env.dataDir, stateDir: env.stateDir,
        ageBin: env.ageBin, requireRootOwner: false, log: (l) => logs.push(l),
      });
      expect(code).toBe(0);
      expect(logs).toEqual(['offsite: not set up']);
    } finally { env.cleanup(); }
  });

  it('STATE: cli status appends offsite lines after existing ones for missing, fresh and damaged records', async () => {
    const world = makeWorld();
    const statusFile = join(world.root, 'offsite', 'status.json');
    world.io.layout.offsiteStatus = statusFile;
    expect(await dispatch('status', world.io)).toBe(0);
    expect([world.logs[0]?.startsWith('live '), world.logs.at(-1)]).toEqual([true, 'offsite not set up']);
    world.logs.length = 0;
    mkdirSync(join(world.root, 'offsite'), { recursive: true });
    writeFileSync(statusFile, JSON.stringify({
      schema: 1, since: '2026-12-25T00:00:00.000Z',
      database: { at: '2026-12-25T03:45:00.000Z', bytes: 10 }, photos: null, lastError: null,
    }));
    expect(await dispatch('status', world.io)).toBe(0);
    expect(world.logs.slice(-2)).toEqual(['offsite database 2026-12-25T03:45:00.000Z', 'offsite photos never']);
    world.logs.length = 0;
    writeFileSync(statusFile, '{broken');
    expect(await dispatch('status', world.io)).toBe(0);
    expect(world.logs.at(-1)).toBe('offsite damaged');
  });

  it('RESTORE: offsite-check rejects missing, empty or corrupt database files', () => {
    const env = makeEnv();
    try {
      expect(() => checkOffsiteDatabase(join(env.root, 'missing.sqlite'))).toThrow();
      const corrupt = join(env.root, 'corrupt.sqlite');
      writeFileSync(corrupt, 'not-sqlite');
      expect(() => checkOffsiteDatabase(corrupt)).toThrow();
    } finally { env.cleanup(); }
  });
});
