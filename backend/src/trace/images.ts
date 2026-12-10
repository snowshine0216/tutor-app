// Photos sent to a model, kept for the trace page under <dataDir>/trace/ (git-ignored, never leaves the Mac).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ImageInput } from '../brain/types';

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };
const MIME = Object.fromEntries(Object.entries(EXT).map(([m, e]) => [e, m]));
const NAME = /^[a-f0-9]{64}\.(jpg|png|webp|heic)$/;

const dirOf = (dataDir: string) => join(dataDir, 'trace');

export const imageName = (img: ImageInput): string =>
  `${createHash('sha256').update(img.base64).digest('hex')}.${EXT[img.mime] ?? 'jpg'}`;

export const validName = (name: string): boolean => NAME.test(name);

export const keepImage = (dataDir: string) => (img: ImageInput): string => {
  const name = imageName(img);
  const file = join(dirOf(dataDir), name);
  if (!existsSync(file)) {
    mkdirSync(dirOf(dataDir), { recursive: true });
    writeFileSync(file, Buffer.from(img.base64, 'base64'));
  }
  return name;
};

export const readImage = (dataDir: string, name: string): ImageInput | null => {
  if (!validName(name)) return null;
  const file = join(dirOf(dataDir), name);
  if (!existsSync(file)) return null;
  return { mime: MIME[name.split('.')[1]], base64: readFileSync(file).toString('base64') };
};

export const clearImages = (dataDir: string): number => {
  if (!existsSync(dirOf(dataDir))) return 0;
  const names = readdirSync(dirOf(dataDir)).filter(validName);
  names.forEach((n) => rmSync(join(dirOf(dataDir), n)));
  return names.length;
};
