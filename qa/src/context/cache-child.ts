// Child process for cache-race.test.ts (T107 review N12). Not a test: it is started twice against one cache directory.
// For each round it announces itself, waits for the parent's `go-<round>` file (the barrier), then makes ONE first delivery
// attempt for a key no other round uses, and prints a JSON array: true = this process was told to deliver (a denial).
// argv: <claim|edit> <cacheDir> <syncDir> <rounds> <name>
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { claimRecord } from './cache';
import { contextOutcome, defaultDeps } from './deliver';

const [mode, cacheDir, syncDir, rounds, name] = process.argv.slice(2);
const ROOT = resolve(import.meta.dirname, '../../..');
const nap = new Int32Array(new SharedArrayBuffer(4));
const waitFor = (f: string): void => { while (!existsSync(f)) Atomics.wait(nap, 0, 0, 2); };

const edit = (i: number) => ({ tool_name: 'Edit', session_id: `S${i}`, tool_input: { file_path: join(ROOT, 'web/src/reading/ReadButton.tsx') } });
const attempt = (i: number): boolean =>
  mode === 'claim' ? claimRecord(cacheDir, `K${i}`) : contextOutcome(edit(i), {}, { ...defaultDeps(ROOT), cacheDir }).reason !== undefined;

const round = (i: number): boolean => {
  writeFileSync(join(syncDir, `ready-${i}-${name}`), '');
  waitFor(join(syncDir, `go-${i}`));
  return attempt(i);
};

process.stdout.write(JSON.stringify(Array.from({ length: Number(rounds) }, (_, i) => round(i))));
