// Run the teaching replay in a worker and wait, so existing rubric commands stay synchronous.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { TalkView } from './talk-examples';

type Replay = { file: string; talks: TalkView[] };
const cache = new Map<string, Replay>();

const waitFor = (flag: Int32Array) => {
  const until = Date.now() + 60_000;
  while (Atomics.load(flag, 0) === 0 && Date.now() < until) Atomics.wait(flag, 0, 0, 250);
  if (Atomics.load(flag, 0) === 0) throw new Error('teaching replay timed out');
};

const readReplay = (out: string, dir: string): Replay => {
  if (!existsSync(out)) throw new Error('teaching replay worker stopped without a result');
  const saved = JSON.parse(readFileSync(out, 'utf8')) as Replay & { error?: string };
  rmSync(dir, { recursive: true, force: true });
  if (saved.error) throw new Error(saved.error);
  return saved;
};

const runWorker = (teachDir: string): Replay => {
  const dir = mkdtempSync(join(tmpdir(), 'talk-replay-'));
  const out = join(dir, 'talks.json');
  const flag = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(new URL('./talk-worker.ts', import.meta.url), {
    workerData: { teachDir, out, sab: flag.buffer }, execArgv: ['--import', 'tsx'],
  });
  waitFor(flag);
  void worker.terminate();
  return readReplay(out, dir);
};

export const replayTalksSync = (teachDir: string): Replay => {
  const hit = cache.get(teachDir);
  if (hit) return hit;
  const saved = runWorker(teachDir);
  cache.set(teachDir, saved);
  return saved;
};
