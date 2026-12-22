import { describe, expect, it } from 'vitest';
import { reportShapeProblems, testsShapeProblems } from './check-schema';

const ROW = { file: 'qa/src/x.test.ts', name: 't', status: 'passed' };
const step = (status: string, name = 'x') => ({ name, status, command: 'npm run x' });
const withSteps = (...steps: ReturnType<typeof step>[]) => ({
  sha: 'a', dirty: false, ok: true, startedAt: 't', steps,
  failed: steps.filter((s) => s.status === 'fail').map((s) => s.name), skipped: steps.filter((s) => s.status === 'skip').map((s) => s.name),
});
const REPORT = withSteps(step('pass', 'checks'));
const withJourney = (j: Record<string, unknown>) => reportShapeProblems({ ...REPORT, journeys: [{ title: 'J1', status: 'passed', ...j }] });

describe('tests.json rows', () => {
  it('accepts every status the Vitest JSON reporter emits', () => {
    for (const status of ['passed', 'failed', 'skipped', 'pending', 'todo']) expect(testsShapeProblems([{ ...ROW, status }])).toEqual([]);
  });

  it('rejects whitespace-only file and name and statuses outside the vocabulary', { meta: { guards: ['R174.1'] } }, () => {
    expect(testsShapeProblems([{ ...ROW, file: ' ' }])).toEqual(['tests.json[0].file is missing or not a non-empty string']);
    expect(testsShapeProblems([{ ...ROW, name: '\t' }])).toEqual(['tests.json[0].name is missing or not a non-empty string']);
    expect(testsShapeProblems([{ ...ROW, status: 'garbage' }])).toEqual(['tests.json[0].status is not one of passed, failed, skipped, pending, todo']);
  });
});

describe('report.json rows', () => {
  it('accepts the step and journey statuses the producers emit', () => {
    for (const status of ['pass', 'fail', 'skip']) expect(reportShapeProblems(withSteps(step(status)))).toEqual([]);
    for (const status of ['passed', 'failed', 'skipped', 'timedOut', 'interrupted', 'unknown']) expect(withJourney({ status })).toEqual([]);
  });

  it('rejects statuses outside each vocabulary and blank names or titles', () => {
    expect(reportShapeProblems({ ...REPORT, steps: [step('garbage')] })).toEqual(['report.steps[0].status is not one of pass, fail, skip']);
    expect(reportShapeProblems({ ...REPORT, steps: [step('pass', ' ')] })).toEqual(['report.steps[0].name is missing or not a non-empty string']);
    expect(withJourney({ status: 'garbage' })).toEqual(['report.journeys[0].status is not one of passed, failed, skipped, timedOut, interrupted, unknown']);
    expect(withJourney({ title: '  ' })).toEqual(['report.journeys[0].title is missing or not a non-empty string']);
  });

  it('requires nested journey steps to be {name, path} rows', () => {
    expect(withJourney({ steps: [{ name: '1 photo', path: 'e2e/1.png' }] })).toEqual([]);
    expect(withJourney({ steps: 'bad' })).toEqual(['report.journeys[0].steps is not an array']);
    expect(withJourney({ steps: [{ name: 1, path: null }] })).toEqual([
      'report.journeys[0].steps[0].name is missing or not a non-empty string',
      'report.journeys[0].steps[0].path is missing or not a string',
    ]);
  });
});
