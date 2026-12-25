import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runOffsite } from '../../../deploy/src/offsite';
import { MAX_OBJECT_BYTES } from '../../../deploy/src/offsite-upload';
import { makeEnv, seedTutorData, startFakeR2, TEST_BUCKET, writeSettingsFile } from './offsite-fixture';
import './test-timeout';

const baseOpts = (env: ReturnType<typeof makeEnv>, settingsPath: string, caCert: string) => ({
  settingsPath, dataDir: env.dataDir, stateDir: env.stateDir,
  ageBin: env.ageBin, caCert, requireRootOwner: false, retryDelaySec: 0,
  now: () => new Date('2026-12-25T03:45:00.000Z'),
  log: () => undefined,
});

describe('offsite COPY', () => {
  it('COPY: stores a checked WAL database copy while open and records after HEAD confirms size', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      const { dbPath } = seedTutorData(env.dataDir);
      const writer = new DatabaseSync(dbPath);
      writer.exec("INSERT INTO attempts (id) VALUES ('a3');");
      const code = await runOffsite('database', baseOpts(env, writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint }), r2.cert));
      writer.close();
      expect(code).toBe(0);
      const key = `/${TEST_BUCKET}/db/tutor-2026-12-25T034500000Z.sqlite.gz.age`;
      expect(r2.objects.has(key)).toBe(true);
      expect(r2.requests.map((r) => r.method)).toEqual(['PUT', 'HEAD']);
      const status = JSON.parse(readFileSync(join(env.stateDir, 'status.json'), 'utf8'));
      expect(status).toMatchObject({ schema: 1, photos: null, database: { at: '2026-12-25T03:45:00.000Z', bytes: r2.objects.get(key)!.bytes.length } });
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('COPY: stores photos under a new stamp and skips absent optional entries', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    let stageDuringPut: string[] = [];
    try {
      mkdirSync(join(env.dataDir, 'trace'), { recursive: true });
      writeFileSync(join(env.dataDir, 'trace', 'only.jpg'), 'img');
      r2.hooks.onPutStart = () => {
        stageDuringPut = readdirSync(join(env.stateDir, 'stage')).flatMap((d) => readdirSync(join(env.stateDir, 'stage', d)));
      };
      const code = await runOffsite('photos', baseOpts(env, writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint }), r2.cert));
      expect(code).toBe(0);
      expect(stageDuringPut.every((name) => name.endsWith('.age'))).toBe(true);
      const key = `/${TEST_BUCKET}/photos/tutor-photos-2026-12-25T034500000Z.tar.age`;
      expect(r2.objects.has(key)).toBe(true);
      expect(JSON.parse(readFileSync(join(env.stateDir, 'status.json'), 'utf8')).photos)
        .toEqual({ at: '2026-12-25T03:45:00.000Z', bytes: r2.objects.get(key)!.bytes.length });
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('COPY: refuses to record success when HEAD does not match uploaded length', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      r2.hooks.headLength = 1;
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      const code = await runOffsite('database', baseOpts(env, settingsPath, r2.cert));
      expect(code).toBe(1);
      const status = JSON.parse(readFileSync(join(env.stateDir, 'status.json'), 'utf8'));
      expect(status.database).toBeNull();
      expect(status.lastError.code).toBe('check');
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('COPY: refuses a file larger than the 4.5 GB upload limit', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      expect(MAX_OBJECT_BYTES).toBe(4_500_000_000);
      const code = await runOffsite('database', { ...baseOpts(env, settingsPath, r2.cert), maxObjectBytes: 10 });
      expect(code).toBe(1);
      expect(r2.requests).toEqual([]);
      const status = JSON.parse(readFileSync(join(env.stateDir, 'status.json'), 'utf8'));
      expect(status.lastError.code).toBe('upload');
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });

  it('COPY: skips a photo that vanishes between listing and copying', async () => {
    const r2 = await startFakeR2();
    const env = makeEnv();
    try {
      seedTutorData(env.dataDir);
      const vanishing = join(env.dataDir, 'trace', 'vanish.jpg');
      writeFileSync(vanishing, 'gone');
      const settingsPath = writeSettingsFile(env.root, { OFFSITE_ENDPOINT: r2.endpoint });
      let removed = false;
      const beforeCopy = (src: string) => {
        if (!removed && src.endsWith('vanish.jpg')) { removed = true; rmSync(vanishing); }
      };
      const code = await runOffsite('photos', { ...baseOpts(env, settingsPath, r2.cert), beforeCopyFile: beforeCopy });
      expect(code).toBe(0);
      expect(existsSync(vanishing)).toBe(false);
    } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
  });
});
