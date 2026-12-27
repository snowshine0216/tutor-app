import { expect, it } from 'vitest';
import { pagesInTrace, unlistedPages } from './visited-pages';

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
  const trace = [event('http://127.0.0.1:8788/check?a=1#x'), event('http://127.0.0.1:8788/check'), event('about:blank'), event('https://example.com/other'), '{"type":"before"}', ''].join('\n');
  expect(pagesInTrace(trace, 'http://127.0.0.1:8788')).toEqual(['/check']);
});
