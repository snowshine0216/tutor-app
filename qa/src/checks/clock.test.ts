import { describe, expect, it } from 'vitest';
import { clockCheck } from './clock';
import type { SourceFile } from './types';

const f = (path: string, ...lines: string[]): SourceFile => ({ path, text: lines.join('\n') });
const lines = (files: SourceFile[]) => clockCheck.run(files).map((x) => `${x.path}:${x.line}`);

describe('C11 clockCheck: no elapsed wall-clock comparisons in tests', () => {
  it('flags direct subtraction inside expect', { meta: { guards: ['R420.4'] } }, () => {
    const file = f('backend/src/a.test.ts',
      "it('fast', () => {",
      '  const start = performance.now();',
      '  expect(performance.now() - start).toBeLessThan(200);',
      '});',
    );
    expect(lines([file])).toEqual(['backend/src/a.test.ts:3']);
  });

  it('flags elapsed stored in a const and then passed to expect', { meta: { guards: ['R420.5'] } }, () => {
    const file = f('shared/src/b.test.ts',
      "it('fast', () => {",
      '  const t0 = Date.now();',
      '  const elapsed = Date.now() - t0;',
      '  expect(elapsed).toBeLessThan(50);',
      '});',
    );
    expect(lines([file])).toEqual(['shared/src/b.test.ts:4']);
  });

  it('flags local clock aliases such as perfNow', { meta: { guards: ['R420.6'] } }, () => {
    const file = f('shared/src/c.test.ts',
      'const perfNow = (): number => Date.now();',
      "it('fast', () => {",
      '  const t0 = perfNow();',
      '  expect(perfNow() - t0).toBeLessThan(15);',
      '});',
    );
    expect(lines([file])).toEqual(['shared/src/c.test.ts:4']);
  });

  it('flags a helper that returns elapsed time and its comparison', { meta: { guards: ['R420.7'] } }, () => {
    const file = f('backend/src/d.test.ts',
      'const closeWithin = async (fn: () => Promise<void>) => {',
      '  const started = Date.now();',
      '  await fn();',
      '  return Date.now() - started;',
      '};',
      "it('stops', async () => {",
      '  const elapsed = await closeWithin(async () => undefined);',
      '  expect(elapsed).toBeLessThan(1000);',
      '});',
    );
    expect(lines([file])).toEqual(['backend/src/d.test.ts:8']);
  });

  it('flags elapsed-time comparisons in if and while conditions', { meta: { guards: ['R420.8'] } }, () => {
    const file = f('web/src/e.test.ts',
      "it('loops', () => {",
      '  const start = performance.now();',
      '  while (performance.now() - start < 2000) {}',
      '  if (performance.now() - start > 500) throw new Error("slow");',
      '});',
    );
    expect(lines([file])).toEqual(['web/src/e.test.ts:3', 'web/src/e.test.ts:4']);
  });

  it('flags Date.now/performance.now elapsed checks even in *.growth.test.ts, while allowing CPU time', () => {
    const growthBad = f('shared/src/g.growth.test.ts',
      'const t0 = Date.now();',
      'expect(Date.now() - t0).toBeLessThan(100);',
    );
    const growthGood = f('shared/src/g.growth.test.ts',
      "import { cpuMs } from './test-growth';",
      'const from = cpuMs();',
      'expect(cpuMs() - from).toBeLessThan(1000);',
    );
    expect(lines([growthBad])).toEqual(['shared/src/g.growth.test.ts:2']);
    expect(lines([growthGood])).toEqual([]);
  });

  it('does not flag timestamps used as data or Date.now() in fixtures', () => {
    const file = f('backend/src/data.test.ts',
      'const stale = () => `pending 1 ${Date.now() - 30_001}`;',
      'const row = { ts: Date.now() - 1000, newer: Date.now() + 50 };',
      'saveKnowledge(db, row, true, Date.now());',
      'const since = Date.now();',
      'expect(row.ts).toBeGreaterThanOrEqual(since);',
    );
    expect(lines([file])).toEqual([]);
  });

  it('ignores non-test files', () => {
    const prod = f('backend/src/service.ts',
      'const t0 = Date.now();',
      'if (Date.now() - t0 > 1000) console.log("slow");',
    );
    expect(lines([prod])).toEqual([]);
  });
});
