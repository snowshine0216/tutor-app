// Read-aloud audio cache: the same text in the same voice and speed is synthesized once (¥0.05–0.10 per sentence).
// Files live in <dataDir>/speak/ (git-ignored).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SpeakInput } from './speak';

export const speakKey = (i: SpeakInput): string =>
  createHash('sha256').update(JSON.stringify([i.text, i.voice, i.speed])).digest('hex');

const NAME = /^[a-f0-9]{64}\.wav$/;

export const speakCache = (dataDir: string) => {
  const dir = join(dataDir, 'speak');
  const file = (i: SpeakInput) => join(dir, `${speakKey(i)}.wav`);
  const names = () => (existsSync(dir) ? readdirSync(dir).filter((n) => NAME.test(n)) : []);
  return {
    get: (i: SpeakInput): Buffer | null => (existsSync(file(i)) ? readFileSync(file(i)) : null),
    put: (i: SpeakInput, wav: Buffer) => { mkdirSync(dir, { recursive: true }); writeFileSync(file(i), wav); },
    stats: () => ({ entries: names().length }),
    clear: () => { const ns = names(); ns.forEach((n) => rmSync(join(dir, n))); return ns.length; },
  };
};
