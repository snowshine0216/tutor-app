import { parentPort, workerData } from 'node:worker_threads';
import { runAutoCase, runManualCase, type Extra } from './matrix-harness';

type AutoJob = { kind: 'auto'; point: string; healthy: boolean; extra: Extra };
type ManualJob = { kind: 'manual'; point: string; healthy: boolean };

const runJob = async (job: AutoJob | ManualJob): Promise<void> => {
  if (job.kind === 'auto') await runAutoCase(job.point, job.healthy, job.extra);
  else await runManualCase(job.point, job.healthy);
};

const jobs = (workerData as { jobs: (AutoJob | ManualJob)[] }).jobs;
for (const job of jobs) await runJob(job);
parentPort?.postMessage('ok');
