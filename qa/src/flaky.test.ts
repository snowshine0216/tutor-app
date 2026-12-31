import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestCase, TestResult } from '@playwright/test/reporter';
import { afterEach, describe, expect, it, vi } from 'vitest';
import VisitedPages from '../e2e/visited-pages';
import { pngFixture } from './grade-fixture';
import { renderHostedSummary } from './hosted-summary';
import { journeyGaps, journeysFrom } from './journeys';
import { caseGaps } from './proof-coverage';
import { stepGaps } from './reconcile';
import { buildReport, renderMarkdown } from './report';

const RUN = '/repo/qa/runs/20261231-000000-abc1234';
const J = `${RUN}/e2e/journeys/j26`;
const att = (name: string, file: string, contentType = 'image/png') => ({ name, contentType, path: `${J}/${file}` });
const origGh = process.env.GITHUB_ACTIONS;
afterEach(() => {
  if (origGh === undefined) delete process.env.GITHUB_ACTIONS;
  else process.env.GITHUB_ACTIONS = origGh;
  vi.resetModules();
});

const loadConfig = async (gh?: string) => {
  if (gh === undefined) delete process.env.GITHUB_ACTIONS;
  else process.env.GITHUB_ACTIONS = gh;
  vi.resetModules();
  return (await import('../e2e/playwright.config')).default;
};

const retryPassJson = () => ({
  suites: [{
    specs: [{
      title: 'J26 diary', file: 'j26.spec.ts',
      tests: [{
        results: [
          {
            status: 'failed', duration: 2000, error: { message: '\x1b[31mTimeout waiting for button\x1b[0m\ndetails' },
            attachments: [att('1 stale-step', 'attempt-0/1.png'), att('screenshot', 'attempt-0/end.png'), att('trace', 'attempt-0/trace.zip', 'application/zip')],
          },
          {
            status: 'passed', duration: 1500,
            attachments: [att('2 pass-step', 'attempt-1/2.png'), att('screenshot', 'attempt-1/end.png'), att('video', 'attempt-1/video.webm', 'video/webm'), att('trace', 'attempt-1/trace.zip', 'application/zip')],
          },
        ],
      }],
    }],
  }],
});

const staleAttemptJson = () => ({
  suites: [{
    specs: [{
      title: 'J26 diary', file: 'j26.spec.ts',
      tests: [{
        results: [
          { status: 'failed', attachments: [att('1 open', 'a0/1.png')] },
          { status: 'passed', attachments: [] },
        ],
      }],
    }],
  }],
});

describe('FLAKY: one hosted retry, never hidden', () => {
  it('enables one retry only when GITHUB_ACTIONS is "true"', { meta: { guards: ['R420.13'] } }, async () => {
    expect((await loadConfig(undefined)).retries).toBe(0);
    expect((await loadConfig('false')).retries).toBe(0);
    expect((await loadConfig('1')).retries).toBe(0);
    expect((await loadConfig('true')).retries).toBe(1);
  });

  it('marks pass-on-retry as flaky with first error and takes artifacts only from the passing attempt', { meta: { guards: ['R420.14'] } }, () => {
    const [row] = journeysFrom(retryPassJson(), RUN);
    expect(row).toEqual({
      title: 'J26 diary', status: 'passed', durationMs: 1500,
      flaky: true, firstError: 'Timeout waiting for button\ndetails',
      steps: [{ name: '2 pass-step', path: 'e2e/journeys/j26/attempt-1/2.png' }],
      end: 'e2e/journeys/j26/attempt-1/end.png',
      video: 'e2e/journeys/j26/attempt-1/video.webm',
      trace: 'e2e/journeys/j26/attempt-1/trace.zip',
    });
    expect(journeyGaps([row], ['J26'])).toEqual([]);
    const md = renderMarkdown(buildReport({ sha: 'a'.repeat(40), dirty: false, startedAt: '2026-12-31T00:00:00Z',
      steps: [{ name: 'e2e', command: 'e2e', status: 'pass', durationMs: 1, output: '' }], journeys: [row] }));
    expect(md).toContain('flaky');
    expect(md).toContain('Timeout waiting for button');
    expect(renderHostedSummary({ report: { journeys: [row] }, problems: [] })).toContain('flaky journey: J26 diary');
  });

  it('fails when both attempts fail', { meta: { guards: ['R420.15'] } }, () => {
    const failed = { status: 'failed', duration: 1000, error: { message: 'boom 1' }, attachments: [] };
    const timedOut = { status: 'timedOut', duration: 60000, error: { message: 'boom 2' }, attachments: [] };
    const [row] = journeysFrom({ suites: [{ specs: [{ title: 'J26 diary', file: 'j26.spec.ts', tests: [{ results: [failed, timedOut] }] }] }] }, RUN);
    expect(row.status).toBe('timedOut');
    expect(row.flaky).toBeUndefined();
    expect(journeyGaps([row], ['J26'])).toEqual(['J26 diary: timedOut']);
  });

  it('never lets a failed attempt satisfy a required step in reconcile or proof-coverage', { meta: { guards: ['R420.16'] } }, () => {
    const specPath = 'qa/e2e/journeys/j26.spec.ts';
    const json = staleAttemptJson();
    const read = () => "test('J26 diary', () => { step(p,i,1,'open',fn) })";
    expect(stepGaps([specPath], json, read)).toEqual([`${specPath} declared but not attached 1 open`]);
    const journeys = journeysFrom(json, RUN);
    const recipe = { id: 'J26', cases: ['J26 diary'], steps: ['1 open'], caseSteps: { 'J26 diary': ['1 open'] } };
    expect(caseGaps([recipe], journeys, () => pngFixture)).toContain('J26 diary step mismatch');
  });

  it('visited-pages checks only the latest attempt per test case', { meta: { guards: ['R420.17'] } }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tutor-visited-'));
    try {
      const traceFile = join(dir, 'trace.trace');
      const zipFile = join(dir, 'trace.zip');
      writeFileSync(traceFile, JSON.stringify({ type: 'frame-snapshot', snapshot: { frameUrl: 'http://127.0.0.1:8788/today' } }));
      execFileSync('zip', ['-j', '-q', zipFile, traceFile]);
      const reporter = new VisitedPages();
      const testCase = { title: 'J26 diary', location: { file: '/repo/qa/e2e/journeys/j26-diary.spec.ts' } } as unknown as TestCase;
      reporter.onTestEnd(testCase, { status: 'failed', attachments: [] } as unknown as TestResult);
      reporter.onTestEnd(testCase, { status: 'passed', attachments: [{ name: 'trace', path: zipFile }] } as unknown as TestResult);
      const outcome = await reporter.onEnd();
      expect(outcome).toBeUndefined();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
