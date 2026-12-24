import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

export const readRepo = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');

export const hasAll = (text: string, needles: readonly string[]): string[] =>
  needles.filter((needle) => !text.includes(needle));
