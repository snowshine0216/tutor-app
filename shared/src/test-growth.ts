// Shared CPU-time growth checker for unit tests across shared, backend and qa.
// Measures thread CPU time (never wall clock), raises n until measurable, and checks n vs 4n with an upper limit.

type ThreadCpu = { threadCpuUsage: () => { user: number; system: number } };

type GrowthOptions = {
  start: number;
  maxN: number;
  repeats?: number;
  minMs?: number;
  maxRatio?: number;
  capMs?: number;
  reason?: string;
  label?: string;
};

type GrowthResult = { n: number; batch: number; baseMs: number; largeMs: number; ratio: number };

const DEFAULT_REPEATS = 5;
const DEFAULT_MIN_MS = 3;
const DEFAULT_MAX_RATIO = 9;
const DEFAULT_CAP_MS = 500;
const PROBE_FACTORS = [1.15, 1.3, 1.5, 2, 3] as const;

const threadProcess = (): ThreadCpu => {
  const proc = (globalThis as { process?: Partial<ThreadCpu> }).process;
  if (typeof proc?.threadCpuUsage !== 'function') {
    throw new Error('process.threadCpuUsage is required for CPU-time growth tests');
  }
  return proc as ThreadCpu;
};

export const cpuMs = (): number => {
  const { user, system } = threadProcess().threadCpuUsage();
  return (user + system) / 1000;
};

// A single synchronous call cannot be interrupted, so the limit is checked between calls.
const timeBatch = (fn: (size: number) => void, size: number, batch: number): number => {
  const from = cpuMs();
  for (let i = 0; i < batch; i += 1) fn(size);
  return cpuMs() - from;
};

const minBatchMs = (fn: (size: number) => void, size: number, batch: number, repeats: number): number => {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < repeats; i += 1) best = Math.min(best, timeBatch(fn, size, batch));
  return best;
};

const validateOptions = (opts: GrowthOptions): Required<Omit<GrowthOptions, 'reason'>> & { reason?: string } => {
  const maxRatio = opts.maxRatio ?? DEFAULT_MAX_RATIO;
  if (maxRatio > DEFAULT_MAX_RATIO && !opts.reason?.trim()) {
    throw new Error(`growth test "${opts.label ?? 'work'}" raises maxRatio to ${maxRatio} without a reason`);
  }
  if (opts.start < 1 || opts.maxN < opts.start * 4) {
    throw new Error(`growth test "${opts.label ?? 'work'}" needs start >= 1 and maxN >= 4 * start`);
  }
  return {
    start: Math.floor(opts.start),
    maxN: Math.floor(opts.maxN),
    repeats: opts.repeats ?? DEFAULT_REPEATS,
    minMs: opts.minMs ?? DEFAULT_MIN_MS,
    maxRatio,
    capMs: opts.capMs ?? DEFAULT_CAP_MS,
    reason: opts.reason,
    label: opts.label ?? 'work',
  };
};

const failCap = (label: string, size: number, baseN: number, ms: number, capMs: number): never => {
  throw new Error(`${label} hit the upper limit of ${capMs} ms CPU at size ${size} (${ms.toFixed(1)} ms, base n=${baseN})`);
};

const findBaseSize = (fn: (size: number) => void, cfg: ReturnType<typeof validateOptions>): { n: number; sampleMs: number } => {
  const limit = Math.floor(cfg.maxN / 4);
  let n = cfg.start;
  while (true) {
    const ms = timeBatch(fn, n, 1);
    if (ms > cfg.capMs) failCap(cfg.label, n, cfg.start, ms, cfg.capMs);
    if (ms >= cfg.minMs || n >= limit) return { n, sampleMs: ms };
    const next = Math.min(limit, Math.max(n + 1, Math.round(n * 1.5)));
    if (next === n) return { n, sampleMs: ms };
    n = next;
  }
};

const pickBatch = (fn: (size: number) => void, n: number, cfg: ReturnType<typeof validateOptions>): number => {
  fn(n);
  const warm = minBatchMs(fn, n, 1, 2);
  if (warm >= cfg.minMs) return 1;
  const rough = Math.ceil(cfg.minMs / Math.max(warm, 0.005));
  const maxBatch = Math.max(1, Math.floor(cfg.capMs / Math.max(warm * 4, 0.005)));
  let batch = Math.max(1, Math.min(rough, maxBatch, 2000));
  while (batch > 1 && timeBatch(fn, n, batch) > cfg.capMs / 4) batch = Math.max(1, Math.floor(batch / 2));
  return batch;
};

const measureBase = (fn: (size: number) => void, n: number, cfg: ReturnType<typeof validateOptions>): { batch: number; baseMs: number } => {
  let batch = pickBatch(fn, n, cfg);
  let baseMs = minBatchMs(fn, n, batch, cfg.repeats);
  for (let tries = 0; tries < 3 && baseMs < cfg.minMs / 2 && batch < 2000 && baseMs * 4 <= cfg.capMs; tries += 1) {
    batch = Math.min(2000, batch * 2);
    baseMs = minBatchMs(fn, n, batch, cfg.repeats);
  }
  return { batch, baseMs };
};

const probeBefore4n = (fn: (size: number) => void, n: number, baseSingle: number, cfg: ReturnType<typeof validateOptions>): void => {
  let prev = n;
  for (const factor of PROBE_FACTORS) {
    const probe = Math.round(n * factor);
    if (probe <= prev || probe >= n * 4) continue;
    prev = probe;
    const ms = timeBatch(fn, probe, 1);
    if (ms > cfg.capMs) failCap(cfg.label, probe, n, ms, cfg.capMs);
    if (baseSingle >= cfg.minMs && ms / Math.max(baseSingle, 0.01) > cfg.maxRatio * 1.5) {
      throw new Error(`${cfg.label} grew faster than linear at probe n=${probe} (${ms.toFixed(1)} ms vs ${baseSingle.toFixed(1)} ms at n=${n})`);
    }
  }
};

export const expectLinearGrowth = (fn: (size: number) => void, opts: GrowthOptions): GrowthResult => {
  const cfg = validateOptions(opts);
  const { n } = findBaseSize(fn, cfg);
  const { batch, baseMs } = measureBase(fn, n, cfg);
  probeBefore4n(fn, n, baseMs / batch, cfg);
  const largeMs = minBatchMs(fn, n * 4, batch, cfg.repeats);
  if (largeMs / batch > cfg.capMs) failCap(cfg.label, n * 4, n, largeMs / batch, cfg.capMs);
  const ratio = largeMs / Math.max(baseMs, 0.05);
  if (ratio > cfg.maxRatio) {
    const msg = `${cfg.label} grew ${ratio.toFixed(1)}x from n=${n} (${baseMs.toFixed(2)} ms) to 4n=${n * 4} (${largeMs.toFixed(2)} ms), faster than linear limit ${cfg.maxRatio}x`;
    throw new Error(msg);
  }
  return { n, batch, baseMs, largeMs, ratio };
};
