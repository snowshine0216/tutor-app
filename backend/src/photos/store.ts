// Content-addressed worksheet photo store under <dataDir>/photos/, separate from trace/.
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic' };
const NAME = /^[a-f0-9]{64}\.(jpg|png|webp|heic)$/;

const photosDir = (dataDir: string) => join(dataDir, 'photos');
const traceDir = (dataDir: string) => join(dataDir, 'trace');

export const validPhotoName = (name: string): boolean => NAME.test(name);
export const photoUrl = (name: string): string => `/api/photos/${name}`;

const mimeOfPhoto = (name: string): string | null =>
  validPhotoName(name) ? MIME[name.split('.')[1]] ?? null : null;

const photoName = (bytes: Buffer, ext: 'jpg' | 'png' | 'webp' | 'heic'): string =>
  `${createHash('sha256').update(bytes).digest('hex')}.${ext}`;

// Write to a sibling temp file then rename, so a half-written picture is never served.
const writeAtomic = (dir: string, name: string, bytes: Buffer): void => {
  mkdirSync(dir, { recursive: true });
  const dest = join(dir, name);
  if (existsSync(dest)) return;
  const tmp = join(dir, `.tmp-${randomUUID()}`);
  try {
    writeFileSync(tmp, bytes);
    renameSync(tmp, dest);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
};

export const putPhoto = (dataDir: string, bytes: Buffer, ext: 'jpg' | 'png' | 'webp' | 'heic'): string => {
  const name = photoName(bytes, ext);
  writeAtomic(photosDir(dataDir), name, bytes);
  return name;
};

export const listTracePhotos = (dataDir: string): string[] => {
  const dir = traceDir(dataDir);
  return existsSync(dir) ? readdirSync(dir).filter(validPhotoName).toSorted() : [];
};

export const copyFromTrace = (dataDir: string, traceName: string): string | null => {
  if (!validPhotoName(traceName)) return null;
  const dest = join(photosDir(dataDir), traceName);
  if (existsSync(dest)) return traceName;
  const src = join(traceDir(dataDir), traceName);
  if (!existsSync(src)) return null;
  writeAtomic(photosDir(dataDir), traceName, readFileSync(src));
  return traceName;
};

export const readPhotoBytes = (dataDir: string, name: string): { mime: string; bytes: Buffer } | null => {
  const mime = mimeOfPhoto(name);
  if (!mime) return null;
  const file = join(photosDir(dataDir), name);
  return existsSync(file) ? { mime, bytes: readFileSync(file) } : null;
};

export const removePhotoFiles = (dataDir: string, names: readonly string[]): void => {
  const dir = photosDir(dataDir);
  names.filter(validPhotoName).forEach((name) => rmSync(join(dir, name), { force: true }));
};
