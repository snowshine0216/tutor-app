import { rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { asOffsiteError, OffsiteError, type OffsiteKind } from './offsite-errors.ts';
import { execAsync } from './offsite-exec.ts';
import { acquireOffsiteLock, releaseOffsiteLock } from './offsite-lock.ts';
import { createStageDir, packDatabase, packPhotos, type PackResult } from './offsite-pack.ts';
import { readOffsiteSettings, type OffsiteSettings } from './offsite-settings.ts';
import {
  readOffsiteStatus, recordFailure, recordSuccess, writeOffsiteStatus, type OffsiteStatus,
} from './offsite-status.ts';
import { uploadEncrypted } from './offsite-upload.ts';

export type OffsiteRunOptions = {
  settingsPath: string;
  dataDir: string;
  stateDir: string;
  ageBin?: string;
  curlBin?: string;
  tarBin?: string;
  caCert?: string;
  requireRootOwner?: boolean;
  maxObjectBytes?: number;
  retryDelaySec?: number;
  pid?: number;
  alive?: (pid: number) => boolean;
  now?: () => Date;
  signal?: AbortSignal;
  log?: (line: string) => void;
  beforeCopyFile?: (src: string) => void;
  onSpawn?: (bin: string, args: readonly string[]) => void;
};

const readPrevStatus = (statusPath: string): OffsiteStatus | null => {
  const res = readOffsiteStatus(statusPath);
  return res.kind === 'ok' ? res.status : null;
};

const loadSettingsSafe = (opts: OffsiteRunOptions): { kind: 'missing' } | { kind: 'ok'; settings: OffsiteSettings } | { kind: 'error'; error: OffsiteError } => {
  try {
    return readOffsiteSettings(opts.settingsPath, { requireRootOwner: opts.requireRootOwner ?? true });
  } catch (error) {
    return { kind: 'error', error: asOffsiteError(error, 'settings') };
  }
};

const encryptFile = async (opts: OffsiteRunOptions, recipient: string, plain: string, dest: string): Promise<void> => {
  const res = await execAsync({
    bin: opts.ageBin ?? '/opt/tutor/age/age',
    args: ['-r', recipient, '-o', dest, plain],
    env: { PATH: '/usr/bin:/bin', LANG: 'C' },
    timeoutMs: 10 * 60_000,
    signal: opts.signal,
    onSpawn: opts.onSpawn,
  });
  if (res.status !== 0) throw new OffsiteError('encrypt', 'age encryption failed');
  const size = statSync(dest, { throwIfNoEntry: false })?.size ?? 0;
  if (size <= 0) throw new OffsiteError('encrypt', 'encrypted file empty');
};

const packKind = (kind: OffsiteKind, opts: OffsiteRunOptions, stageDir: string, now: Date): Promise<PackResult> => {
  if (kind === 'database') return packDatabase(opts.dataDir, stageDir, now);
  return packPhotos({
    dataDir: opts.dataDir,
    stageDir,
    now,
    tarBin: opts.tarBin ?? '/usr/bin/tar',
    signal: opts.signal,
    beforeCopyFile: opts.beforeCopyFile,
    onSpawn: opts.onSpawn,
  });
};

const executeRun = async (kind: OffsiteKind, opts: OffsiteRunOptions, settings: OffsiteSettings, stageDir: string, now: Date): Promise<number> => {
  const packed = await packKind(kind, opts, stageDir, now);
  const encrypted = join(stageDir, 'payload.age');
  await encryptFile(opts, settings.recipient, packed.plainFile, encrypted);
  for (const path of packed.cleanupPaths) rmSync(path, { recursive: true, force: true });
  return uploadEncrypted({
    settings,
    objectKey: packed.objectKey,
    filePath: encrypted,
    stageDir,
    curlBin: opts.curlBin,
    caCert: opts.caCert,
    maxObjectBytes: opts.maxObjectBytes,
    retryDelaySec: opts.retryDelaySec,
    signal: opts.signal,
    onSpawn: opts.onSpawn,
  });
};

const recordAndLogError = (statusPath: string, kind: OffsiteKind, error: unknown, now: Date, log: (l: string) => void): number => {
  const safe = asOffsiteError(error, 'pack');
  const prev = readPrevStatus(statusPath);
  writeOffsiteStatus(statusPath, recordFailure(prev, kind, safe.code, now));
  log(`offsite ${kind} failed (${safe.code}): ${safe.message}`);
  return 1;
};

const runLocked = async (
  kind: OffsiteKind,
  opts: OffsiteRunOptions,
  loaded: { kind: 'ok'; settings: OffsiteSettings } | { kind: 'error'; error: OffsiteError },
  now: Date,
  log: (line: string) => void,
): Promise<number> => {
  const statusPath = join(opts.stateDir, 'status.json');
  let stageDir: string | undefined;
  try {
    if (loaded.kind === 'error') return recordAndLogError(statusPath, kind, loaded.error, now, log);
    stageDir = createStageDir(join(opts.stateDir, 'stage'));
    const bytes = await executeRun(kind, opts, loaded.settings, stageDir, now);
    writeOffsiteStatus(statusPath, recordSuccess(readPrevStatus(statusPath), kind, bytes, now));
    log(`offsite ${kind}: ok (${bytes} bytes)`);
    return 0;
  } catch (error) {
    return recordAndLogError(statusPath, kind, error, now, log);
  } finally {
    if (stageDir) rmSync(stageDir, { recursive: true, force: true });
  }
};

export const runOffsite = async (kind: OffsiteKind, opts: OffsiteRunOptions): Promise<number> => {
  const log = opts.log ?? ((line: string) => { console.log(line); });
  const now = (opts.now ?? (() => new Date()))();
  const loaded = loadSettingsSafe(opts);
  if (loaded.kind === 'missing') { log('offsite: not set up'); return 0; }
  const lockFile = join(opts.stateDir, 'lock');
  if (!acquireOffsiteLock(lockFile, opts.pid ?? process.pid, opts.alive ?? (() => false))) {
    log('offsite: another run is active');
    return 1;
  }
  try { return await runLocked(kind, opts, loaded, now, log); }
  finally { releaseOffsiteLock(lockFile); }
};
