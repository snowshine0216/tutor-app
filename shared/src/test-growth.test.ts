import { describe, expect, it } from 'vitest';
import { cpuMs, expectLinearGrowth } from './test-growth';

const sink = { value: 0 };

const linearWork = (n: number): void => {
  let acc = 0;
  for (let i = 0; i < n; i += 1) acc = (acc + i * 3 + 1) | 0;
  sink.value = acc;
};

const quadraticWork = (n: number): void => {
  let acc = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) acc = (acc + i + j) | 0;
  }
  sink.value = acc;
};

const exponentialWork = (n: number): void => {
  const fib = (k: number): number => (k <= 1 ? k : fib(k - 1) + fib(k - 2));
  sink.value = fib(n);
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
    expect(() => expectLinearGrowth(quadraticWork, { start: 200, maxN: 12_000, label: 'quad' }))
      .toThrow(/quad.*grew.*faster than linear/i);
  });

  it('fails exponential work quickly via the upper limit without hanging', { meta: { guards: ['R420.3'] } }, () => {
    expect(() => expectLinearGrowth(exponentialWork, { start: 18, maxN: 100, minMs: 2, capMs: 120, label: 'exp' }))
      .toThrow(/exp.*(upper limit|faster than linear)/i);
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
