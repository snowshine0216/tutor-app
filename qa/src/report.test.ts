import { describe, expect, it } from 'vitest';
import { buildReport, exitCode, renderMarkdown, runDirName, tail } from './report';

const step = (name: string, status: 'pass' | 'fail' | 'skip', durationMs = 1000) =>
  ({ name, command: `npm run ${name}`, status, durationMs, output: '' });

describe('buildReport', () => {
  it('is ok when every step passes', () => {
    const r = buildReport({ sha: 'abc1234def', dirty: false, startedAt: '2026-12-11T10:00:00.000Z', steps: [step('typecheck', 'pass'), step('test', 'pass')] });
    expect(r.ok).toBe(true);
    expect(r.failed).toEqual([]);
    expect(r.durationMs).toBe(2000);
  });

  it('names every failed step and is not ok', () => {
    const r = buildReport({ sha: 'abc', dirty: false, startedAt: 't', steps: [step('typecheck', 'fail'), step('test', 'pass'), step('build', 'fail')] });
    expect(r.ok).toBe(false);
    expect(r.failed).toEqual(['typecheck', 'build']);
  });

  it('is not ok when nothing ran', () => {
    expect(buildReport({ sha: 'abc', dirty: false, startedAt: 't', steps: [] }).ok).toBe(false);
  });

  it('treats a skipped step as not proven, so the run is not ok', () => {
    const r = buildReport({ sha: 'abc', dirty: false, startedAt: 't', steps: [step('test', 'pass'), step('e2e', 'skip')] });
    expect(r.ok).toBe(false);
    expect(r.skipped).toEqual(['e2e']);
  });

  it('keeps the dirty flag so evidence from an uncommitted tree can be rejected later', () => {
    expect(buildReport({ sha: 'abc', dirty: true, startedAt: 't', steps: [step('test', 'pass')] }).dirty).toBe(true);
  });

  it('does not mutate the steps it is given', () => {
    const steps = Object.freeze([Object.freeze(step('test', 'pass'))]);
    expect(() => buildReport({ sha: 'abc', dirty: false, startedAt: 't', steps })).not.toThrow();
  });
});

describe('exitCode', () => {
  it('is 0 only for an ok report', () => {
    expect(exitCode(buildReport({ sha: 'a', dirty: false, startedAt: 't', steps: [step('test', 'pass')] }))).toBe(0);
    expect(exitCode(buildReport({ sha: 'a', dirty: false, startedAt: 't', steps: [step('test', 'fail')] }))).toBe(1);
  });
});

describe('runDirName', () => {
  it('sorts by time and carries the short sha', () => {
    expect(runDirName('2026-12-11T10:05:09.123Z', 'abc1234def5678')).toBe('20261211-100509-abc1234');
  });
});

describe('tail', () => {
  it('keeps the last n lines', () => {
    expect(tail('a\nb\nc\nd', 2)).toBe('c\nd');
    expect(tail('a', 5)).toBe('a');
  });
});

describe('renderMarkdown', () => {
  it('shows verdict, commit, dirty warning and one row per step', () => {
    const r = buildReport({ sha: 'abc1234def', dirty: true, startedAt: '2026-12-11T10:00:00.000Z', steps: [step('typecheck', 'pass', 1500), { ...step('test', 'fail', 2500), output: 'FAIL x.test.ts' }] });
    const md = renderMarkdown(r);
    expect(md).toContain('# verify: FAIL');
    expect(md).toContain('abc1234def');
    expect(md).toContain('uncommitted changes');
    expect(md).toContain('| typecheck | pass | 1.5 s |');
    expect(md).toContain('| test | fail | 2.5 s |');
    expect(md).toContain('FAIL x.test.ts');
  });

  it('says PASS and has no dirty warning on a clean passing run', () => {
    const md = renderMarkdown(buildReport({ sha: 'abc', dirty: false, startedAt: 't', steps: [step('test', 'pass')] }));
    expect(md).toContain('# verify: PASS');
    expect(md).not.toContain('uncommitted changes');
  });

  it('T48: links each journey\'s step screenshots, end screenshot, video and trace, relative to the report', () => {
    const journeys = [
      { title: 'J1 checks a sheet', status: 'passed', durationMs: 1400, steps: [{ name: '1 check-page', path: 'e2e/j/1.png' }, { name: '2 photo', path: 'e2e/j/2.png' }], end: 'e2e/j/end.png', video: 'e2e/j/video.webm', trace: 'e2e/j/trace.zip' },
      { title: 'J2 fails', status: 'failed', durationMs: 60000, steps: [] },
    ];
    const md = renderMarkdown(buildReport({ sha: 'abc', dirty: false, startedAt: 't', steps: [step('e2e', 'fail')], journeys }));
    expect(md).toContain('## Journeys');
    expect(md).toContain('| J1 checks a sheet | passed | 1.4 s | [video](<e2e/j/video.webm>) · [trace](<e2e/j/trace.zip>) · [end](<e2e/j/end.png>) · steps: [1 check-page](<e2e/j/1.png>), [2 photo](<e2e/j/2.png>) |');
    expect(md).toContain('| J2 fails | failed | 60.0 s | no files |');
  });

  it('T48: has no Journeys section when no journeys were recorded', () => {
    expect(renderMarkdown(buildReport({ sha: 'abc', dirty: false, startedAt: 't', steps: [step('test', 'pass')] }))).not.toContain('## Journeys');
  });
});
