import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestCase, TestResult } from '@playwright/test/reporter';
import { expect, it, vi } from 'vitest';
import VisitedPages, { pagesInTrace, unlistedPages } from './visited-pages';

const recipe = (id: string, routes: string[]) => ({ id, spec: `qa/e2e/journeys/${id.toLowerCase()}-x.spec.ts`, routes });

it('names every page a journey really opened that its routes leave out', { meta: { guards: ['R362.51'] } }, () => {
  const visits = [
    { file: '/repo/qa/e2e/journeys/j7-x.spec.ts', pages: ['/', '/check', '/parent/trace'] },
    { file: '/repo/qa/e2e/journeys/j7-x.spec.ts', pages: ['/check'] },
    { file: '/repo/qa/e2e/journeys/j1-x.spec.ts', pages: ['/check'] },
    { file: '/repo/qa/e2e/journeys/j99-new.spec.ts', pages: ['/read'] },
  ];
  expect(unlistedPages(visits, [recipe('J7', ['/parent/trace']), recipe('J1', ['/check'])]))
    .toEqual(['J7 opens /check', 'j99-new.spec.ts is not in the feature map']);
});

it('reads the pages from a trace, without queries, other sites or repeats', { meta: { guards: ['R362.52'] } }, () => {
  const event = (url: string) => JSON.stringify({ type: 'frame-snapshot', snapshot: { frameUrl: url } });
  const trace = [event('http://127.0.0.1:8788/check?a=1#x'), event('http://127.0.0.1:8788/check'), event('about:blank'), event('https://example.com/other'), '{"type":"before"}', 'not-json', ''].join('\n');
  expect(pagesInTrace(trace)).toEqual(['/check']);
});

const journey = (title: string) => ({ title, location: { file: 'qa/e2e/journeys/j7-model-switch.spec.ts' } }) as TestCase;

it('fails the browser run and names the journey when its trace is missing', { meta: { guards: ['R362.64'] } }, async () => {
  const reporter = new VisitedPages();
  const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  try {
    reporter.onTestEnd(journey('J7 skipped recording'), { status: 'skipped', attachments: [] } as unknown as TestResult);
    expect.soft(await reporter.onEnd()).toBeUndefined();
    reporter.onTestEnd(journey('J7 missing recording'), { status: 'passed', attachments: [] } as unknown as TestResult);
    expect.soft(await reporter.onEnd()).toEqual({ status: 'failed' });
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('J7 missing recording'));
  } finally { stderr.mockRestore(); }
});

const snapshot = (url: string) => JSON.stringify({ type: 'frame-snapshot', snapshot: { frameUrl: url } });

const traceZip = (urls: readonly string[]) => {
  const dir = mkdtempSync(join(tmpdir(), 'visited-pages-'));
  writeFileSync(join(dir, 'page.trace'), urls.map(snapshot).join('\n'));
  const zip = join(dir, 'trace.zip');
  execFileSync('zip', ['-qj', zip, join(dir, 'page.trace')]);
  return { zip, dir };
};

const recording = (title: string, zip: string) => {
  const reporter = new VisitedPages();
  reporter.onTestEnd(journey(title), { status: 'passed', attachments: [{ name: 'trace', path: zip }] } as unknown as TestResult);
  return reporter;
};

it('counts a page on another local port, ignores another site, and fails a run with no app page', { meta: { guards: ['R362.68'] } }, async () => {
  const local = traceZip(['http://127.0.0.1:9001/check', 'http://localhost:9002/check', 'https://example.com/other']);
  const foreign = traceZip(['https://example.com/other', 'about:blank']);
  const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  try {
    expect.soft(pagesInTrace(['http://127.0.0.1:9001/check', 'https://example.com/other'].map(snapshot).join('\n'))).toEqual(['/check']);
    expect.soft(await recording('J7 other local port', local.zip).onEnd()).toBeUndefined();
    expect.soft(await recording('J7 other site only', foreign.zip).onEnd()).toEqual({ status: 'failed' });
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('J7 other site only'));
  } finally {
    stderr.mockRestore();
    rmSync(local.dir, { recursive: true, force: true });
    rmSync(foreign.dir, { recursive: true, force: true });
  }
});

it('accepts traces from all three worker ports in one run and rejects foreign origins', { meta: { guards: ['R423.6'] } }, async () => {
  const zips = [8830, 8831, 8832].map((port) => traceZip([`http://127.0.0.1:${port}/check`]));
  const reporter = new VisitedPages();
  const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  try {
    zips.forEach(({ zip }, i) => reporter.onTestEnd(journey(`J1 worker ${i}`), { status: 'passed', attachments: [{ name: 'trace', path: zip }] } as unknown as TestResult));
    expect.soft(await reporter.onEnd()).toBeUndefined();
    expect.soft(pagesInTrace(snapshot('https://example.com/check'))).toEqual([]);
  } finally {
    stderr.mockRestore();
    zips.forEach(({ dir }) => rmSync(dir, { recursive: true, force: true }));
  }
});
