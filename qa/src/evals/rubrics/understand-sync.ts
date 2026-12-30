// Run the understand replay in a worker and wait, so rubric commands stay synchronous.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { UnderstandView } from './understand-examples';

type Replay = { file: string; talks: UnderstandView[] };

const waitFor = (flag: Int32Array) => {
  const until = Date.now() + 90_000;
  while (Atomics.load(flag, 0) === 0 && Date.now() < until) Atomics.wait(flag, 0, 0, 250);
  if (Atomics.load(flag, 0) === 0) throw new Error('understand replay timed out');
};

const readReplay = (out: string, dir: string): Replay => {
  if (!existsSync(out)) throw new Error('understand replay worker stopped without a result');
  const saved = JSON.parse(readFileSync(out, 'utf8')) as Replay & { error?: string };
  rmSync(dir, { recursive: true, force: true });
  if (saved.error) throw new Error(saved.error);
  return saved;
};

export const replayUnderstandSync = (path: string): Replay => {
  const dir = mkdtempSync(join(tmpdir(), 'understand-replay-'));
  const out = join(dir, 'talks.json');
  const flag = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(new URL('./understand-worker.ts', import.meta.url), {
    workerData: { path, out, sab: flag.buffer }, execArgv: ['--import', 'tsx'],
  });
  waitFor(flag);
  void worker.terminate();
  return readReplay(out, dir);
};
