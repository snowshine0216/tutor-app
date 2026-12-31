import { describe, expect, it } from 'vitest';
import { cpuMs, expectLinearGrowth } from './test-growth';

const sink = { value: 0 };

const linearWork = (n: number): void => {
  let acc = 0;
  for (let i = 0; i < n; i += 1) acc = (acc + i * 3 + 1) | 0;
  sink.value = acc;
};

// The inner loop is its own function: V8 optimises one nested loop only sometimes, and the same work then costs 8 times as much.
const row = (i: number, n: number): number => {
  let acc = 0;
  for (let j = 0; j < n; j += 1) acc = (acc + i + j) | 0;
  return acc;
};

const quadraticWork = (n: number): void => {
  let acc = 0;
  for (let i = 0; i < n; i += 1) acc = (acc + row(i, n)) | 0;
  sink.value = acc;
};

const exponentialWork = (n: number): void => {
  const fib = (k: number): number => (k <= 1 ? k : fib(k - 1) + fib(k - 2));
  sink.value = fib(n);
};

const makeStepClock = (stepMs: number) => {
  let now = 0;
  return {
    clock: () => Math.floor(now / stepMs) * stepMs,
    advance: (ms: number) => { now += ms; },
  };
};

const countedWork = (cost: (n: number) => number, advance: (ms: number) => void) => {
  let calls = 0;
  const fn = (n: number): void => {
    calls += 1;
    advance(cost(n));
  };
  return { fn, count: () => calls };
};

describe('test-growth helper', () => {
  it('measures thread CPU time monotonically', () => {
    const start = cpuMs();
    linearWork(50_000);
    expect(cpuMs()).toBeGreaterThanOrEqual(start);
  });

  it('passes linear work at n and 4n', { meta: { guards: ['R420.1'] } }, () => {
    const result = expectLinearGrowth(linearWork, { start: 1_000, maxN: 200_000, label: 'linear' });
    expect(result.n).toBeGreaterThanOrEqual(1_000);
    expect(result.ratio).toBeLessThanOrEqual(9);
  });

  it('fails quadratic work clearly above linear growth', { meta: { guards: ['R420.2'] }, timeout: 15_000 }, () => {
    expect(() => expectLinearGrowth(quadraticWork, { start: 200, maxN: 3_200, label: 'quad' }))
      .toThrow(/quad.*grew.*faster than linear/i);
  });

  it('fails exponential work quickly via the upper limit without hanging', { meta: { guards: ['R420.3'] } }, () => {
    expect(() => expectLinearGrowth(exponentialWork, { start: 18, maxN: 100, minMs: 2, capMs: 120, label: 'exp' }))
      .toThrow(/exp.*(upper limit|faster than linear)/i);
  });

  it('passes linear work and fails quadratic work on a 4 ms step clock with bounded calls', { meta: { guards: ['R420.33'] } }, () => {
    const linClk = makeStepClock(4);
    const lin = countedWork((n) => n * 0.001, linClk.advance);
    const res = expectLinearGrowth(lin.fn, { start: 100, maxN: 4_000, label: 'lin4ms', clock: linClk.clock });
    expect(res.ratio).toBeGreaterThanOrEqual(3);
    expect(res.ratio).toBeLessThanOrEqual(6);
    expect(lin.count()).toBeLessThan(300);

    const quadClk = makeStepClock(4);
    const quad = countedWork((n) => n * n * 0.00001, quadClk.advance);
    expect(() => expectLinearGrowth(quad.fn, { start: 50, maxN: 2_000, label: 'quad4ms', clock: quadClk.clock }))
      .toThrow(/quad4ms.*grew.*faster than linear/i);
    expect(quad.count()).toBeLessThan(400);
  });

  it('fails clearly on a zero reading or total CPU limit instead of passing', { meta: { guards: ['R420.34'] } }, () => {
    const zeroClk = makeStepClock(4);
    const zero = countedWork(() => 0, zeroClk.advance);
    expect(() => expectLinearGrowth(zero.fn, { start: 10, maxN: 100, label: 'zero', clock: zeroClk.clock }))
      .toThrow(/zero.*(measurable|total limit|batch)/i);

    const slowClk = makeStepClock(4);
    const slow = countedWork((n) => n * 0.05, slowClk.advance);
    expect(() => expectLinearGrowth(slow.fn, { start: 100, maxN: 400, totalMs: 50, label: 'budget', clock: slowClk.clock }))
      .toThrow(/budget.*total limit/i);
  });

  it('requires a reason when maxRatio is raised above the default', () => {
    expect(() => expectLinearGrowth(linearWork, { start: 100, maxN: 1000, maxRatio: 20 }))
      .toThrow(/reason/i);
    expect(() => expectLinearGrowth(quadraticWork, { start: 200, maxN: 1000, maxRatio: 25, reason: 'bounded O(n^2) fixture' }))
      .not.toThrow();
  });

  it('batches fast work when n is capped by maxN so bounded algorithms stay measurable', () => {
    const result = expectLinearGrowth((n) => linearWork(n * 20), { start: 200, maxN: 800, minMs: 2, label: 'bounded' });
    expect(result.n).toBe(200);
    expect(result.ratio).toBeLessThanOrEqual(9);
  });
});
