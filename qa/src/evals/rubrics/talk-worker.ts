// Worker entry: replay teaching talks off the main thread so the rubric CLI can stay synchronous.
import { writeFileSync } from 'node:fs';
import { workerData } from 'node:worker_threads';
import { replayTalks } from './talk-replay';

const { teachDir, out, sab } = workerData as { teachDir: string; out: string; sab: SharedArrayBuffer };
const done = () => { Atomics.store(new Int32Array(sab), 0, 1); Atomics.notify(new Int32Array(sab), 0); };

const run = async () => {
  try {
    writeFileSync(out, JSON.stringify(await replayTalks(teachDir)));
  } catch (e) {
    writeFileSync(out, JSON.stringify({ error: (e as Error).message }));
  }
  done();
};

await run();
