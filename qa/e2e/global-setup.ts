// I/O edge: before any journey, ask the server who it is and stop the run unless it is the seeded fake instance (T57).
import type { FullConfig } from '@playwright/test';
import { fakeInstanceProblem } from './identity';

export default async (config: FullConfig) => {
  const base = config.projects[0]?.use.baseURL ?? '';
  const port = Number(new URL(base).port);
  const reply = await fetch(`${base}/api/settings`).then((r) => r.json()).catch(() => null);
  const problem = fakeInstanceProblem(port, reply);
  if (problem) throw new Error(`verify:e2e refused: ${problem}`);
};
