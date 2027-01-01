// I/O edge: before any journey, ask every worker server who it is and stop the run unless all are seeded fake instances (T57, T182).
import type { FullConfig } from '@playwright/test';
import { checkServers } from './identity';
import { e2eConfig } from './workers';

const configPorts = (config: FullConfig): number[] =>
  (config.projects ?? []).flatMap((project) => {
    const base = project.use?.baseURL;
    return base ? [Number(new URL(base).port)] : [];
  });

export default async (config: FullConfig) => {
  const ports = [...new Set([...e2eConfig(process.env).ports, ...configPorts(config)])];
  const problems = await checkServers(ports, (port) => fetch(`http://127.0.0.1:${port}/api/settings`).then((r) => r.json()));
  if (problems.length) throw new Error(`verify:e2e refused: ${problems.join('; ')}`);
};
