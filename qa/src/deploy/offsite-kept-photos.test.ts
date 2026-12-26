// T127: the pictures of 答题记录 (photos/) are part of the weekly off-server copy (T130).
import { describe, expect, it } from 'vitest';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { runOffsite } from '../../../deploy/src/offsite';
import { makeEnv, seedTutorData, startFakeR2, TEST_BUCKET, writeSettingsFile } from './offsite-fixture';
import './test-timeout';

const KEY = `/${TEST_BUCKET}/photos/tutor-photos-2026-12-25T034500000Z.tar.age`;
const name = `${'a'.repeat(64)}.jpg`;

const run = (env: ReturnType<typeof makeEnv>, endpoint: string, caCert: string) => runOffsite('photos', {
  settingsPath: writeSettingsFile(env.root, { OFFSITE_ENDPOINT: endpoint }), dataDir: env.dataDir, stateDir: env.stateDir,
  ageBin: env.ageBin, caCert, requireRootOwner: false, retryDelaySec: 0, now: () => new Date('2026-12-25T03:45:00.000Z'), log: () => undefined,
});

/** Opens a stored copy the way the SOP does and reads the picture in it. */
const pictureIn = ({ root, ageBin }: ReturnType<typeof makeEnv>, stored: Buffer) => {
  const out = join(root, 'out');
  mkdirSync(out);
  writeFileSync(join(root, 'dl.age'), stored);
  spawnSync(ageBin, ['-d', '-o', join(root, 'dl.tar'), join(root, 'dl.age')]);
  spawnSync('tar', ['-xf', join(root, 'dl.tar'), '-C', out]);
  return readFileSync(join(out, 'photos', name), 'utf8');
};

const copyAndOpen = async (prepare: (dataDir: string) => void) => {
  const r2 = await startFakeR2();
  const env = makeEnv();
  try {
    seedTutorData(env.dataDir);
    mkdirSync(join(env.dataDir, 'photos'));
    writeFileSync(join(env.dataDir, 'photos', name), 'parent-upload');
    prepare(env.dataDir);
    const code = await run(env, r2.endpoint, r2.cert);
    return { code, picture: code === 0 ? pictureIn(env, r2.objects.get(KEY)!.bytes) : undefined };
  } finally { await r2.close(); r2.cleanup(); env.cleanup(); }
};

describe('offsite copy of the 答题记录 pictures', () => {
  it('KEEP: the weekly off-server copy holds the pictures of 答题记录 and gives them back', { meta: { guards: ['R322.1'] } }, async () => {
    expect(await copyAndOpen(() => undefined)).toEqual({ code: 0, picture: 'parent-upload' });
  });

  it('KEEP: the pictures are still copied after 清除调用记录 emptied trace/', { meta: { guards: ['R322.2'] } }, async () => {
    expect(await copyAndOpen((dataDir) => rmSync(join(dataDir, 'trace', 'worksheet-1.jpg')))).toEqual({ code: 0, picture: 'parent-upload' });
  });

  it('KEEP: the pictures are still copied when a restore left no trace/ folder', { meta: { guards: ['R322.4'] } }, async () => {
    expect(await copyAndOpen((dataDir) => rmSync(join(dataDir, 'trace'), { recursive: true }))).toEqual({ code: 0, picture: 'parent-upload' });
  });
});
