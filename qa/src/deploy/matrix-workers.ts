import { Worker } from 'node:worker_threads';
import { EXTRAS, POINTS, ROLLBACK } from './matrix-harness';

const chunk = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: size }, (_, i) => items.filter((_, n) => n % size === i)).filter((part) => part.length > 0);

const startWorker = (part: unknown, resolve: () => void, reject: (error: Error) => void): void => {
  const worker = new Worker(new URL('./matrix-worker.ts', import.meta.url), { workerData: { jobs: part }, execArgv: ['--import', 'tsx'] });
  worker.on('message', () => resolve());
  worker.on('error', reject);
  worker.on('exit', (code) => { if (code !== 0) reject(new Error(`matrix worker ${code}`)); });
};

const runWorkers = async (jobs: readonly unknown[]): Promise<void> => {
  await Promise.all(chunk(jobs, 6).map((part) => new Promise<void>((resolve, reject) => startWorker(part, resolve, reject))));
};

export const runAutoMatrix = async (): Promise<void> => {
  const jobs = POINTS.flatMap((point) => [true, false].flatMap((healthy) => EXTRAS.map((extra) => ({ kind: 'auto', point, healthy, extra }))));
  await runWorkers(jobs);
};

export const runManualMatrix = async (): Promise<void> => {
  const jobs = ROLLBACK.flatMap((point) => [true, false].map((healthy) => ({ kind: 'manual', point, healthy })));
  await runWorkers(jobs);
};
