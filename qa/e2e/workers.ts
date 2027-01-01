// Pure: how many Playwright workers run, which loopback ports they drive, and which port belongs to one worker.
import { FAMILY_PORT } from './identity';

export type WorkerEnv = {
  GITHUB_ACTIONS?: string;
  QA_REUSE?: string;
  QA_WORKERS?: string;
  QA_PORT?: string;
  QA_PORTS?: string;
};

export type E2EConfig = { workers: number; ports: number[]; reuse: boolean };

const DEFAULT_PORT = 8788;
const MAX_PORT = 65535;
const POSITIVE_INT = /^[1-9]\d*$/;
const NON_NEGATIVE_INT = /^(0|[1-9]\d*)$/;

const parsePort = (raw: string, label: string): number => {
  if (!POSITIVE_INT.test(raw)) throw new Error(`invalid ${label} port "${raw}"`);
  const port = Number(raw);
  if (port > MAX_PORT) throw new Error(`${label} port ${port} exceeds ${MAX_PORT}`);
  if (port === FAMILY_PORT) throw new Error(`port ${FAMILY_PORT} is the family app: the journeys never drive it`);
  return port;
};

const maxWorkers = (env: WorkerEnv): number => {
  if (env.QA_REUSE === '1') return 1;
  if (env.GITHUB_ACTIONS === 'true') return 2;
  return 3;
};

export const resolveWorkers = (env: WorkerEnv): number => {
  const limit = maxWorkers(env);
  if (env.QA_WORKERS === undefined) return limit;
  if (!POSITIVE_INT.test(env.QA_WORKERS)) throw new Error(`invalid QA_WORKERS "${env.QA_WORKERS}"`);
  const requested = Number(env.QA_WORKERS);
  if (requested > limit) throw new Error(`QA_WORKERS=${requested} exceeds limit ${limit}`);
  return requested;
};

const parsePortList = (raw: string, workers: number): number[] => {
  const ports = raw.split(',').map((part) => parsePort(part, 'QA_PORTS'));
  if (new Set(ports).size !== ports.length) throw new Error(`QA_PORTS contains duplicate ports: ${raw}`);
  if (ports.length < workers) throw new Error(`QA_PORTS has ${ports.length} port(s), need ${workers}`);
  return ports.slice(0, workers);
};

const portRange = (baseRaw: string | undefined, workers: number): number[] => {
  const base = baseRaw === undefined ? DEFAULT_PORT : parsePort(baseRaw, 'QA_PORT');
  return Array.from({ length: workers }, (_, i) => parsePort(String(base + i), 'QA_PORT'));
};

export const resolvePorts = (env: WorkerEnv, workers: number): number[] =>
  env.QA_PORTS !== undefined ? parsePortList(env.QA_PORTS, workers) : portRange(env.QA_PORT, workers);

export const workerPort = (ports: readonly number[], rawIndex: string | undefined): number => {
  const label = rawIndex ?? '0';
  if (!NON_NEGATIVE_INT.test(label)) throw new Error(`invalid TEST_PARALLEL_INDEX "${label}"`);
  const index = Number(label);
  if (index >= ports.length) throw new Error(`TEST_PARALLEL_INDEX=${index} is outside the ${ports.length} configured port(s)`);
  return ports[index];
};

export const e2eConfig = (env: WorkerEnv): E2EConfig => {
  const workers = resolveWorkers(env);
  return { workers, ports: resolvePorts(env, workers), reuse: env.QA_REUSE === '1' };
};
