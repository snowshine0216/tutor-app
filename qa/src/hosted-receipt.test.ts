import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hostedTestsProblems } from './hosted-report';
import { hostedFixture } from './hosted-report-fixture';
import { renderHostedSummary } from './hosted-summary';

const TWO_PASSED = [
  { file: 'shared/src/x.test.ts', name: 'one', status: 'passed' },
  { file: 'shared/src/x.test.ts', name: 'two', status: 'passed' },
];
type RunCtx = ReturnType<typeof hostedFixture> & { dir: string };

const withRun = (fn: (ctx: RunCtx) => void) => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-hosted-receipt-'));
  try {
    const latest = join(dir, 'latest');
    const fx = hostedFixture(dir, latest, true);
    writeFileSync(latest, `${dir}\n`);
    writeFileSync(join(dir, 'tests.json'), JSON.stringify(TWO_PASSED));
    fx.writeReport(fx.report);
    fn({ ...fx, dir });
  } finally { rmSync(dir, { recursive: true, force: true }); }
};

const expectFail = (res: ReturnType<RunCtx['runCli']>, text: string, label?: string) => {
  expect(res.status, label).toBe(1);
  expect(res.stderr, label).toContain(text);
};

const assertTamperedArtifacts = ({ dir, report, runCli }: RunCtx) => {
  expect(runCli().status).toBe(0);
  expect(runCli('--full').status).toBe(0);
  writeFileSync(join(dir, 'tests.json'), JSON.stringify([TWO_PASSED[0]]));
  expectFail(runCli(), 'tests.json does not match its receipt hash', 'row missing');
  writeFileSync(join(dir, 'tests.json'), JSON.stringify([TWO_PASSED[0], TWO_PASSED[0], TWO_PASSED[1]]));
  const repeated = runCli();
  expectFail(repeated, 'tests.json does not match its receipt hash', 'row repeated');
  expect(repeated.stderr).toContain('duplicate test "shared/src/x.test.ts :: one"');
  writeFileSync(join(dir, 'tests.json'), JSON.stringify(TWO_PASSED));
  writeFileSync(join(dir, 'report.json'), JSON.stringify({ ...report, journeys: [{ ...report.journeys[0], durationMs: 9 }] }));
  expectFail(runCli(), 'report.json does not match its receipt hash', 'report changed');
};

const assertBadReceipts = ({ dir, report, runCli, sign }: RunCtx) => {
  writeFileSync(join(dir, 'report.json'), JSON.stringify(report));
  rmSync(join(dir, 'receipt.json'));
  expectFail(runCli(), 'receipt.json is missing', 'missing receipt');
  expectFail(runCli('--full'), 'receipt.json is missing', 'missing receipt --full');
  sign({ sha: 'b'.repeat(40) });
  expectFail(runCli(), 'receipt sha', 'wrong commit receipt');
  for (const bad of ['{broken', 'null', '[]', '{}']) {
    writeFileSync(join(dir, 'receipt.json'), bad);
    expectFail(runCli(), 'receipt', bad);
  }
};

const assertSummaryOrder = () => {
  const failedTests = Array.from({ length: 2 }, (_, i) => ({ file: `f${i}.test.ts`, name: `c${i}`, status: 'failed' }));
  const summary = renderHostedSummary({
    report: { steps: [{ name: 'test', status: 'fail' }], journeys: [{ title: 'J1 fail', status: 'failed' }] },
    tests: failedTests,
    problems: ['failed step "test"', 'failed journey "J1 fail" (failed)', 'receipt.json is missing: the artifacts cannot be tied to this run'],
  }).trim().split('\n');
  const receiptIdx = summary.findIndex((l) => l.includes('receipt.json'));
  expect(summary.indexOf('- failed step: test')).toBeLessThan(receiptIdx);
  expect(summary.findIndex((l) => l.includes('f0.test.ts :: c0'))).toBeLessThan(receiptIdx);
  expect(summary.findIndex((l) => l.includes('J1 fail'))).toBeLessThan(receiptIdx);
  expect(summary.length).toBeLessThanOrEqual(20);
};

const assertDuplicateCases = () => {
  const dup = [TWO_PASSED[0], TWO_PASSED[0]];
  expect(hostedTestsProblems(dup)).toEqual(['duplicate test "shared/src/x.test.ts :: one"']);
  expect(hostedTestsProblems([TWO_PASSED[0], { ...TWO_PASSED[0], status: 'failed' }]))
    .toEqual(['failed test "shared/src/x.test.ts :: one"', 'duplicate test "shared/src/x.test.ts :: one"']);
  expect(hostedTestsProblems([
    { file: 'shared/src/x.test.ts', name: 'a :: b', status: 'passed' },
    { file: 'shared/src/x.test.ts :: a', name: 'b', status: 'passed' },
  ])).toEqual([]);
};

describe('hosted receipt and duplicate tests', () => {
  it('refuses tampered rows, changed report, missing, malformed or wrong-commit receipts on PR and --full', { meta: { guards: ['R422.12'] }, timeout: 60_000 }, () => {
    withRun((ctx) => { assertTamperedArtifacts(ctx); assertBadReceipts(ctx); });
    assertSummaryOrder();
  });

  it('refuses duplicate test entries naming the file and test title', { meta: { guards: ['R422.13'] }, timeout: 60_000 }, () => {
    assertDuplicateCases();
    withRun(({ dir, runCli, sign }) => {
      writeFileSync(join(dir, 'tests.json'), JSON.stringify([TWO_PASSED[0], TWO_PASSED[0], TWO_PASSED[1]]));
      sign();
      expectFail(runCli(), 'duplicate test "shared/src/x.test.ts :: one"');
    });
  });
});
