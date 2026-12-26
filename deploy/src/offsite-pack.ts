import {
  chmodSync, copyFileSync, createReadStream, createWriteStream,
  lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { backupDatabase, backupStamp } from './backup.ts';
import { regularStat } from './safe-files.ts';
import { OffsiteError } from './offsite-errors.ts';
import { execAsync } from './offsite-exec.ts';

export type PackResult = {
  plainFile: string;
  objectKey: string;
  cleanupPaths: string[];
};

const OPTIONAL_DIRS = ['photos', 'lab', 'figures', 'voice-incidents'] as const;
const OPTIONAL_FILES = ['video-tasks.json'] as const;

export const createStageDir = (stageRoot: string): string => {
  mkdirSync(stageRoot, { recursive: true, mode: 0o700 });
  chmodSync(stageRoot, 0o700);
  for (const name of readdirSync(stageRoot)) {
    rmSync(join(stageRoot, name), { recursive: true, force: true });
  }
  const dir = mkdtempSync(join(stageRoot, 'run-'));
  chmodSync(dir, 0o700);
  return dir;
};

const assertRegularSource = (sourceDb: string): void => {
  try {
    const stat = regularStat(sourceDb);
    if (!stat || stat.size === 0) throw new OffsiteError('source', 'database missing or empty');
  } catch (error) {
    if (error instanceof OffsiteError) throw error;
    throw new OffsiteError('source', 'database source refused');
  }
};

const gzipFile = async (input: string, output: string): Promise<void> => {
  try {
    await pipeline(createReadStream(input), createGzip(), createWriteStream(output, { mode: 0o600 }));
  } catch {
    throw new OffsiteError('pack', 'gzip failed');
  }
};

export const packDatabase = async (dataDir: string, stageDir: string, now: Date): Promise<PackResult> => {
  const sourceDb = join(dataDir, 'tutor.sqlite');
  assertRegularSource(sourceDb);
  const copyPath = join(stageDir, 'copy.sqlite');
  try { await backupDatabase(sourceDb, copyPath); }
  catch { throw new OffsiteError('source', 'database backup or integrity check failed'); }
  const gzPath = join(stageDir, 'copy.sqlite.gz');
  await gzipFile(copyPath, gzPath);
  rmSync(copyPath, { force: true });
  return {
    plainFile: gzPath,
    objectKey: `db/tutor-${backupStamp(now)}.sqlite.gz.age`,
    cleanupPaths: [gzPath],
  };
};

const isErrno = (error: unknown, code: string): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && (error as { code: string }).code === code;

const copySingleFile = (src: string, dest: string, beforeCopy?: (src: string) => void): boolean => {
  beforeCopy?.(src);
  try {
    const stat = regularStat(src);
    if (!stat) return false;
    mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
    copyFileSync(src, dest);
    chmodSync(dest, 0o600);
    return true;
  } catch (error) {
    if (isErrno(error, 'ENOENT')) return false;
    throw new OffsiteError('source', 'photo file refused');
  }
};

const copyTree = (srcDir: string, destDir: string, beforeCopy?: (src: string) => void): number => {
  const entries = readdirSync(srcDir);
  let count = 0;
  for (const name of entries) {
    const src = join(srcDir, name);
    const stat = lstatSync(src, { throwIfNoEntry: false });
    if (!stat) continue;
    if (stat.isSymbolicLink()) throw new OffsiteError('source', 'symlink refused in photo folder');
    if (stat.isDirectory()) count += copyTree(src, join(destDir, name), beforeCopy);
    else if (stat.isFile() && copySingleFile(src, join(destDir, name), beforeCopy)) count += 1;
  }
  return count;
};

const dirExistsNoLink = (path: string, required: boolean): boolean => {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) {
    if (required) throw new OffsiteError('source', 'required photo folder missing');
    return false;
  }
  if (!stat.isDirectory()) throw new OffsiteError('source', 'photo folder is not a directory');
  return true;
};

const copyOptionalEntries = (dataDir: string, filesRoot: string, beforeCopy?: (src: string) => void): string[] => {
  const included: string[] = [];
  for (const name of OPTIONAL_DIRS) {
    if (dirExistsNoLink(join(dataDir, name), false) && copyTree(join(dataDir, name), join(filesRoot, name), beforeCopy) > 0) {
      included.push(name);
    }
  }
  for (const name of OPTIONAL_FILES) {
    if (copySingleFile(join(dataDir, name), join(filesRoot, name), beforeCopy)) included.push(name);
  }
  return included;
};

const runTar = async (opts: {
  tarBin: string;
  archive: string;
  filesRoot: string;
  entries: string[];
  signal?: AbortSignal;
  onSpawn?: (bin: string, args: readonly string[]) => void;
}): Promise<void> => {
  const res = await execAsync({
    bin: opts.tarBin,
    args: ['-cf', opts.archive, '-C', opts.filesRoot, ...opts.entries],
    env: { PATH: '/usr/bin:/bin', LANG: 'C', COPYFILE_DISABLE: '1' },
    timeoutMs: 10 * 60_000,
    signal: opts.signal,
    onSpawn: opts.onSpawn,
  });
  if (res.status !== 0) throw new OffsiteError('pack', 'tar failed');
};

export const packPhotos = async (opts: {
  dataDir: string;
  stageDir: string;
  now: Date;
  tarBin: string;
  signal?: AbortSignal;
  beforeCopyFile?: (src: string) => void;
  onSpawn?: (bin: string, args: readonly string[]) => void;
}): Promise<PackResult> => {
  const filesRoot = join(opts.stageDir, 'files');
  const traceDir = join(opts.dataDir, 'trace');
  dirExistsNoLink(traceDir, true);
  const traceCount = copyTree(traceDir, join(filesRoot, 'trace'), opts.beforeCopyFile);
  const optional = copyOptionalEntries(opts.dataDir, filesRoot, opts.beforeCopyFile);
  // 清除调用记录 empties trace/ but not photos/ (T127): only when both are empty is something wrong.
  if (traceCount === 0 && !optional.includes('photos')) throw new OffsiteError('source', 'no photos in trace folder');
  const entries = [...(traceCount ? ['trace'] : []), ...optional];
  const archive = join(opts.stageDir, 'photos.tar');
  await runTar({ tarBin: opts.tarBin, archive, filesRoot, entries, signal: opts.signal, onSpawn: opts.onSpawn });
  rmSync(filesRoot, { recursive: true, force: true });
  return {
    plainFile: archive,
    objectKey: `photos/tutor-photos-${backupStamp(opts.now)}.tar.age`,
    cleanupPaths: [archive, filesRoot],
  };
};
