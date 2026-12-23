import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { barGaps, scoreGot, scoreSet, setSchema, summaryLine, type CaseSet } from './retrieval';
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
  it('treats a case as nothing-fits only without right and also-fine notes', { meta: { guards: ['R240.1'] } }, () => {
    const { cases } = setSchema.parse({ notes, cases: [one(1, 'q', [], ['M1'])] });
    const score = (got: string[]) => scoreGot(cases, [got]);
    for (const got of [[], ['M1']]) expect(score(got)).toMatchObject({ none: 0, nothing: 0, unrelated: 0, failing: [] });
    expect(score(['M2'])).toMatchObject({ none: 0, unrelated: 1, failing: [1] });
    expect(score(['M1', 'M2'])).toMatchObject({ unrelated: 1, failing: [1] });
  });
  it('counts oneOf as one right note, found by either, with neither one unrelated', { meta: { guards: ['R240.2'] } }, () => {
    const { cases } = setSchema.parse({ notes, cases: [{ ...one(1, 'q', []), oneOf: ['M1', 'M2'] }] });
    const score = (got: string[]) => scoreGot(cases, [got]);
    for (const got of [['M1'], ['M2'], ['M1', 'M2']]) {
      expect(score(got)).toMatchObject({ right: 1, found: 1, unrelated: 0, none: 0, nothing: 0, failing: [] });
    }
    expect(score([])).toMatchObject({ right: 1, found: 0, unrelated: 0, none: 0, nothing: 0, failing: [1] });
    expect(score(['M3'])).toMatchObject({ found: 0, unrelated: 1, failing: [1] });
    expect(barGaps({ ...score([]), cases: 1 })).toEqual(['missed 1 right notes (at most 0)']);
  });
  it('adds oneOf to the required right notes, also in the keyword report', () => {
    const set = { notes, cases: [{ ...one(1, '8+5', ['M3']), oneOf: ['M1', 'M2'] }] };
    expect(scoreSet(set, false)).toMatchObject({ right: 2, found: 1, unrelated: 0, failing: [1] });
  });
  it('rejects a oneOf of one note, an unknown note or a note listed elsewhere', () => {
    const parse = (extra: object) => () => setSchema.parse({ notes, cases: [{ ...one(1, 'q', []), ...extra }] });
    for (const extra of [{ oneOf: ['M1'] }, { oneOf: ['M1', 'M1'] }, { oneOf: ['M1', 'X9'] },
      { oneOf: ['M1', 'M2'], right: ['M1'] }, { oneOf: ['M1', 'M2'], alsoFine: ['M2'] }]) {
      expect(parse(extra)).toThrow(/oneOf/);
    }
    expect(parse({ oneOf: [] })).not.toThrow();
    expect(parse({})).not.toThrow();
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
  const absent = join(dir, 'absent.json');
  it('passes on a good made-up set and says skipped when the private file is absent', { meta: { guards: ['R235.3'] } }, async () => {
    const report = await retrievalReport(file('good.json', JSON.stringify(good)), absent, null);
    expect(report.passed).toBe(true);
    expect(report.private).toBe('skipped');
    expect(report.lines.join('\n')).toContain('private: skipped');
    expect(report.lines.join('\n')).toContain('information only');
  });
  it('gives the keyword scores as information: for a named case set they never fail the run', async () => {
    const report = await retrievalReport(file('bad.json', JSON.stringify(bad)), absent, null);
    expect(report.passed).toBe(true);
    expect(report.lines.join('\n')).toMatch(/keyword search is below the bar/);
  });
  it('fails on recorded picks that miss the bar or no longer cover the cases', async () => {
    const made = file('good.json', JSON.stringify(good));
    expect((await retrievalReport(made, absent, file('empty.json', '[]'))).passed).toBe(false);
    const stale = [{ key: 'old', set: 'made-up', repeat: 1, case: 1, provider: 'deepseek', model: 'deepseek-flash', effort: 'low', calls: [] }];
    expect((await retrievalReport(made, absent, file('stale.json', JSON.stringify(stale)))).passed).toBe(false);
  });
  it('never prints note text or titles, even for a broken file', async () => {
    const report = await retrievalReport(file('good.json', JSON.stringify(good)), file('private.json', JSON.stringify(bad)), null);
    expect(report.lines.join('\n')).not.toMatch(/凑十|整时|先用十减/);
    expect(report.passed).toBe(true); // the private set never gates
    await expect(retrievalReport(join(dir, 'good.json'), file('broken.json', '{"notes": 凑十法'))).rejects.toThrow(/^cannot read the private cases$/);
  });
});
