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
  expect(pagesInTrace(trace, 'http://127.0.0.1:8788')).toEqual(['/check']);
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
