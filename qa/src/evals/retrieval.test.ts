import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { barGaps, scoreSet, summaryLine, type CaseSet } from './retrieval';
import { retrievalReport } from './retrieval-run';

const notes: CaseSet['notes'] = [
  { id: 'M1', subject: 'math', topic: '凑十法', note: '先凑成十' },
  { id: 'M2', subject: 'math', topic: '破十法', note: '先用十减' },
  { id: 'M3', subject: 'math', topic: '整时和半时', note: '分针指 12 是几时' },
];
const one = (id: number, question: string, right: string[], alsoFine: string[] = []) =>
  ({ id, subject: 'math' as const, question, right, alsoFine });
const good = { notes, cases: [one(1, '8+5', ['M1']), one(2, '14-8', ['M2']), one(3, '45+20', [])] };
const bad = { notes, cases: [one(1, '8+5', ['M3']), one(2, '14-8', ['M1'], ['M2']), one(3, '整时和半时', [])] };

describe('retrieval scorer', () => {
  it('counts right notes found, unrelated ones (alsoFine is neither) and nothing when nothing fits', () => {
    expect(scoreSet(good, true)).toEqual({ cases: 3, right: 2, found: 2, unrelated: 0, none: 1, nothing: 1, failing: [] });
    expect(scoreSet(bad, true)).toEqual({ cases: 3, right: 2, found: 0, unrelated: 2, none: 1, nothing: 0, failing: [1, 2, 3] });
  });
  it('allows one missed and one unrelated note per ten cases, and demands nothing for every none case', () => {
    const score = { cases: 20, right: 18, found: 16, unrelated: 2, none: 4, nothing: 4, failing: [] };
    expect(barGaps(score)).toEqual([]);
    expect(barGaps({ ...score, found: 15 })).toHaveLength(1);
    expect(barGaps({ ...score, unrelated: 3 })).toHaveLength(1);
    expect(barGaps({ ...score, nothing: 3 })).toHaveLength(1);
    expect(barGaps({ ...score, cases: 9, found: 17, unrelated: 0 })).toHaveLength(1);
    expect(summaryLine('made-up', score)).toContain('right notes found 16/18, unrelated notes added 2, nothing when nothing fits 4/4');
  });
});

const dir = mkdtempSync(join(tmpdir(), 'retrieval-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const file = (name: string, content: string) => { writeFileSync(join(dir, name), content); return join(dir, name); };

describe('retrieval report', () => {
  it('passes on a good made-up set and says skipped when the private file is absent', () => {
    const report = retrievalReport(file('good.json', JSON.stringify(good)), join(dir, 'absent.json'));
    expect(report.passed).toBe(true);
    expect(report.private).toBe('skipped');
    expect(report.lines.join('\n')).toContain('private: skipped');
  });
  it('fails when the made-up set misses the bar, not for the private set', () => {
    const poor = file('bad.json', JSON.stringify(bad));
    expect(retrievalReport(poor, join(dir, 'absent.json')).passed).toBe(false);
    expect(retrievalReport(file('good.json', JSON.stringify(good)), poor).passed).toBe(true);
  });
  it('never prints note text or titles, even for a broken file', () => {
    const report = retrievalReport(file('good.json', JSON.stringify(good)), file('private.json', JSON.stringify(bad)));
    expect(report.lines.join('\n')).not.toMatch(/凑十|整时|先用十减/);
    expect(() => retrievalReport(join(dir, 'good.json'), file('broken.json', '{"notes": 凑十法'))).toThrow(/^cannot read the private cases$/);
  });
});
