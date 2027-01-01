import { describe, expect, it } from 'vitest';
import { featureIds, journeyGaps, journeysFrom } from './journeys';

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

describe('P2 review #2: journeyGaps — verify passes only if every journey passed and every mapped journey ran', () => {
  const row = (title: string, status = 'passed') => ({ title, status, durationMs: 1, steps: [] });
  it('is empty when every mapped journey ran and passed', () => {
    expect(journeyGaps([row('J1 check'), row('J2 correct')], ['J1', 'J2'])).toEqual([]);
  });
  it('names a journey that did not pass, including a skipped one', () => {
    expect(journeyGaps([row('J1 check', 'failed'), row('J2 correct', 'skipped')], ['J1', 'J2'])).toEqual(['J1 check: failed', 'J2 correct: skipped']);
  });
  it('names a mapped journey that did not run (a focused run, or a deleted spec)', () => {
    expect(journeyGaps([row('J1 check')], ['J1', 'J4'])).toEqual(['J4 is in the verification map but did not run']);
    expect(journeyGaps([], ['J1'])).toEqual(['J1 is in the verification map but did not run']);
  });
  it('fails when a journey is missing, failed, or listed twice', { meta: { guards: ['R423.7'] } }, () => {
    expect(journeyGaps([row('J1 check'), row('J1 check')], ['J1'])).toEqual(['J1 check listed 2 times']);
    expect(journeyGaps([row('J1 check', 'failed'), row('J1 check'), row('J2 extra')], ['J1', 'J3'])).toEqual([
      'J1 check: failed',
      'J1 check listed 2 times',
      'J3 is in the verification map but did not run',
    ]);
  });
});

describe('featureIds', () => {
  it('reads the journey ids from the Features section of the verification map only', () => {
    const map = ['# map', '## Features', '- [J1 Check](./j1.md) covers x.', '- [J10 Ten](./j10.md) y.', '## Not driven yet', '- [J9 later](./j9.md)'].join('\n');
    expect(featureIds(map)).toEqual(['J1', 'J10']);
  });
});
