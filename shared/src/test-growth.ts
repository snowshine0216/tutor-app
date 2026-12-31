// Shared CPU-time growth checker for unit tests across shared, backend and qa.
// Measures thread CPU time (never wall clock), doubles batch until measurable, and compares n vs 4n per call.

type ThreadCpu = { threadCpuUsage: () => { user: number; system: number } };
type Work = (size: number) => void;
type Clock = () => number;

type GrowthOptions = {
  start: number;
  maxN: number;
  repeats?: number;
  minMs?: number;
  maxRatio?: number;
  capMs?: number;
  totalMs?: number;
  reason?: string;
  label?: string;
  clock?: Clock;
};

type Config = {
  start: number;
  maxN: number;
  repeats: number;
  minMs: number;
  maxRatio: number;
  capMs: number;
  totalMs: number;
  reason?: string;
  label: string;
  clock: Clock;
};

type RunCtx = { startedAt: number; baseN: number };
type GrowthResult = { n: number; batch: number; largeBatch: number; baseMs: number; largeMs: number; ratio: number };

const DEFAULT_REPEATS = 3;
const DEFAULT_MIN_MS = 20;
const DEFAULT_MAX_RATIO = 9;
const DEFAULT_CAP_MS = 500;
const DEFAULT_TOTAL_MS = 2000;
const MAX_BATCH = 65_536;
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

// A single synchronous call cannot be interrupted, so limits are checked between calls.
const timeBatch = (fn: Work, size: number, batch: number, clock: Clock): number => {
  const from = clock();
  for (let i = 0; i < batch; i += 1) fn(size);
  return clock() - from;
};

const failCap = (label: string, size: number, baseN: number, ms: number, capMs: number): never => {
  throw new Error(`${label} hit the upper limit of ${capMs} ms CPU at size ${size} (${ms.toFixed(1)} ms, base n=${baseN})`);
};

const failTotal = (cfg: Config, size: number, spent: number): never => {
  throw new Error(
    `growth test "${cfg.label}" hit the total limit of ${cfg.totalMs} ms CPU at size ${size} (${spent.toFixed(1)} ms spent; need >= ${cfg.minMs} ms sample)`,
  );
};

const failUnmeasurable = (label: string, n: number, minMs: number, bestMs: number, batch: number): never => {
  throw new Error(
    `growth test "${label}" could not collect a measurable >= ${minMs} ms sample at n=${n} (best ${bestMs.toFixed(2)} ms at batch=${batch})`,
  );
};

const checkTotal = (cfg: Config, ctx: RunCtx, size: number): void => {
  const spent = cfg.clock() - ctx.startedAt;
  if (spent >= cfg.totalMs) failTotal(cfg, size, spent);
};

const minBatchMs = (fn: Work, size: number, batch: number, cfg: Config, ctx: RunCtx): number => {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < cfg.repeats; i += 1) {
    checkTotal(cfg, ctx, size);
    const ms = timeBatch(fn, size, batch, cfg.clock);
    if (ms > cfg.capMs && batch === 1) failCap(cfg.label, size, ctx.baseN, ms, cfg.capMs);
    if (ms < best) best = ms;
  }
  return best;
};

const checkOptions = (opts: GrowthOptions, label: string, maxRatio: number, minMs: number): void => {
  if (maxRatio > DEFAULT_MAX_RATIO && !opts.reason?.trim()) {
    throw new Error(`growth test "${label}" raises maxRatio to ${maxRatio} without a reason`);
  }
  if (opts.start < 1 || opts.maxN < opts.start * 4) {
    throw new Error(`growth test "${label}" needs start >= 1 and maxN >= 4 * start`);
  }
  if (minMs <= 0) throw new Error(`growth test "${label}" needs minMs > 0`);
};

const validateOptions = (opts: GrowthOptions): Config => {
  const label = opts.label ?? 'work';
  const maxRatio = opts.maxRatio ?? DEFAULT_MAX_RATIO;
  const minMs = opts.minMs ?? DEFAULT_MIN_MS;
  checkOptions(opts, label, maxRatio, minMs);
  return {
    start: Math.floor(opts.start), maxN: Math.floor(opts.maxN),
    repeats: Math.max(1, Math.floor(opts.repeats ?? DEFAULT_REPEATS)),
    minMs, maxRatio, capMs: opts.capMs ?? DEFAULT_CAP_MS,
    totalMs: opts.totalMs ?? DEFAULT_TOTAL_MS, reason: opts.reason,
    label, clock: opts.clock ?? cpuMs,
  };
};

const findBaseSize = (fn: Work, cfg: Config, ctx: RunCtx): number => {
  const limit = Math.floor(cfg.maxN / 4);
  const stopMs = Math.min(cfg.minMs, 4);
  let n = cfg.start;
  while (true) {
    checkTotal(cfg, ctx, n);
    const ms = timeBatch(fn, n, 1, cfg.clock);
    if (ms > cfg.capMs) failCap(cfg.label, n, cfg.start, ms, cfg.capMs);
    if ((ms > 0 && ms >= stopMs) || n >= limit) return n;
    const next = Math.min(limit, Math.max(n + 1, Math.round(n * 1.5)));
    if (next === n) return n;
    n = next;
  }
};

const pickBatch = (fn: Work, n: number, cfg: Config, ctx: RunCtx): number => {
  checkTotal(cfg, ctx, n);
  fn(n);
  let batch = 1;
  while (batch <= MAX_BATCH) {
    checkTotal(cfg, ctx, n);
    const ms = timeBatch(fn, n, batch, cfg.clock);
    if (ms > cfg.capMs) failCap(cfg.label, n, ctx.baseN, ms, cfg.capMs);
    if (ms >= cfg.minMs) return batch;
    if (batch === MAX_BATCH) failUnmeasurable(cfg.label, n, cfg.minMs, ms, batch);
    batch = Math.min(MAX_BATCH, batch * 2);
  }
  return failUnmeasurable(cfg.label, n, cfg.minMs, 0, MAX_BATCH);
};

const measureBase = (fn: Work, n: number, cfg: Config, ctx: RunCtx): { batch: number; baseMs: number } => {
  let batch = pickBatch(fn, n, cfg, ctx);
  let baseMs = minBatchMs(fn, n, batch, cfg, ctx);
  while (baseMs < cfg.minMs && batch < MAX_BATCH) {
    batch = Math.min(MAX_BATCH, batch * 2);
    baseMs = minBatchMs(fn, n, batch, cfg, ctx);
  }
  if (baseMs <= 0 || baseMs < cfg.minMs) failUnmeasurable(cfg.label, n, cfg.minMs, baseMs, batch);
  return { batch, baseMs };
};

const probeBefore4n = (fn: Work, n: number, baseSingle: number, cfg: Config, ctx: RunCtx): void => {
  let prev = n;
  for (const factor of PROBE_FACTORS) {
    const probe = Math.round(n * factor);
    if (probe <= prev || probe >= n * 4) continue;
    prev = probe;
    checkTotal(cfg, ctx, probe);
    const ms = timeBatch(fn, probe, 1, cfg.clock);
    if (ms > cfg.capMs) failCap(cfg.label, probe, n, ms, cfg.capMs);
    if (baseSingle >= cfg.minMs && ms / baseSingle > cfg.maxRatio * 1.5) {
      throw new Error(`${cfg.label} grew faster than linear at probe n=${probe} (${ms.toFixed(1)} ms vs ${baseSingle.toFixed(1)} ms at n=${n})`);
    }
  }
};

export const expectLinearGrowth = (fn: Work, opts: GrowthOptions): GrowthResult => {
  const cfg = validateOptions(opts);
  const ctx: RunCtx = { startedAt: cfg.clock(), baseN: cfg.start };
  const n = findBaseSize(fn, cfg, ctx);
  ctx.baseN = n;
  const { batch, baseMs } = measureBase(fn, n, cfg, ctx);
  const basePerCall = baseMs / batch;
  probeBefore4n(fn, n, basePerCall, cfg, ctx);
  const largeBatch = Math.max(1, Math.floor(batch / 4));
  const largeMs = minBatchMs(fn, n * 4, largeBatch, cfg, ctx);
  const largePerCall = largeMs / largeBatch;
  if (largePerCall > cfg.capMs) failCap(cfg.label, n * 4, n, largePerCall, cfg.capMs);
  const ratio = largePerCall / basePerCall;
  if (ratio > cfg.maxRatio) {
    const msg = `${cfg.label} grew ${ratio.toFixed(1)}x from n=${n} (${basePerCall.toFixed(4)} ms/call, batch=${batch}) to 4n=${n * 4} (${largePerCall.toFixed(4)} ms/call, batch=${largeBatch}), faster than linear limit ${cfg.maxRatio}x`;
    throw new Error(msg);
  }
  return { n, batch, largeBatch, baseMs, largeMs, ratio };
};
