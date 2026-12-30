// Worker entry: replay an understand recording off the main thread so the rubric CLI stays synchronous.
import { writeFileSync } from 'node:fs';
import { workerData } from 'node:worker_threads';
import { replayUnderstand } from './understand-replay';

const { path, out, sab } = workerData as { path: string; out: string; sab: SharedArrayBuffer };
const done = () => { Atomics.store(new Int32Array(sab), 0, 1); Atomics.notify(new Int32Array(sab), 0); };

const run = async () => {
  try {
    writeFileSync(out, JSON.stringify(await replayUnderstand(path)));
  } catch (e) {
    writeFileSync(out, JSON.stringify({ error: (e as Error).message }));
  }
  done();
};

await run();
