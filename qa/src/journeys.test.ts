import { describe, expect, it } from 'vitest';
import { journeysFrom } from './journeys';

const RUN = '/repo/qa/runs/20261211-070000-abc1234';
const J = `${RUN}/e2e/journeys/j1-check-J1-c1ddc`;
const png = (name: string, file: string) => ({ name, contentType: 'image/png', path: `${J}/${file}` });
const result = (status: string, attachments: unknown[], duration = 1423) => ({ status, duration, attachments });
const spec = (title: string, results: unknown[]) => ({ title, file: 'j1-check.spec.ts', tests: [{ status: 'expected', results }] });

const J1 = spec('J1 child checks a math sheet', [result('passed', [
  png('1 check-page', 'attachments/1-check-page-d39d.png'),
  png('2 photo-picked', 'attachments/2-photo-picked-57f4.png'),
  png('screenshot', 'test-finished-1.png'),
  { name: 'video', contentType: 'video/webm', path: `${J}/video.webm` },
  { name: 'trace', contentType: 'application/zip', path: `${J}/trace.zip` },
])]);

describe('journeysFrom: one row per journey from Playwright\'s JSON report, with links relative to the run folder', () => {
  it('lists the step screenshots in order, the end screenshot, the video and the trace', () => {
    expect(journeysFrom({ suites: [{ title: 'j1-check.spec.ts', specs: [J1] }] }, RUN)).toEqual([{
      title: 'J1 child checks a math sheet',
      status: 'passed',
      durationMs: 1423,
      steps: [
        { name: '1 check-page', path: 'e2e/journeys/j1-check-J1-c1ddc/attachments/1-check-page-d39d.png' },
        { name: '2 photo-picked', path: 'e2e/journeys/j1-check-J1-c1ddc/attachments/2-photo-picked-57f4.png' },
      ],
      end: 'e2e/journeys/j1-check-J1-c1ddc/test-finished-1.png',
      video: 'e2e/journeys/j1-check-J1-c1ddc/video.webm',
      trace: 'e2e/journeys/j1-check-J1-c1ddc/trace.zip',
    }]);
  });

  it('reports the last attempt and finds journeys inside describe blocks', () => {
    const retried = spec('J2 inner', [result('failed', []), result('timedOut', [], 60000)]);
    const json = { suites: [{ title: 'f', specs: [], suites: [{ title: 'group', specs: [retried] }] }] };
    expect(journeysFrom(json, RUN)).toEqual([{ title: 'J2 inner', status: 'timedOut', durationMs: 60000, steps: [] }]);
  });

  it('is empty for anything that is not a Playwright report', () => {
    expect(journeysFrom(null, RUN)).toEqual([]);
    expect(journeysFrom({ suites: 'x' }, RUN)).toEqual([]);
  });
});
