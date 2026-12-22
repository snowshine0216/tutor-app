// F08: the offline gate takes the repeats and case ids it expects from outside the recording, so a recording or a
// case file that lost some cannot pass. Runs on copies of the committed made-up files (free, no network).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import type { PickRecord } from './retrieval-jobs';
import { retrievalReport } from './retrieval-run';

const committed = (name: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../evals/retrieval/${name}`, import.meta.url)), 'utf8'));
const set = committed('cases.json') as { cases: unknown[] };
const records = committed('replies.json') as PickRecord[];

const dir = mkdtempSync(join(tmpdir(), 'gate-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const file = (name: string, value: unknown) => { writeFileSync(join(dir, name), JSON.stringify(value)); return join(dir, name); };
file('prompts.json', committed('prompts.json'));
const failed = async (cases: object, recorded: PickRecord[]) => {
  const report = await retrievalReport(file('cases.json', cases), join(dir, 'absent.json'), file('replies.json', recorded));
  return { passed: report.passed, lines: report.lines.filter((l) => l.startsWith('FAIL')).join('\n') };
};

describe('offline retrieval gate', () => {
  it('passes on the committed cases and recording', async () => {
    expect(await failed(set, records)).toEqual({ passed: true, lines: '' });
  });
  it('fails when a whole repeat is gone from the recording', async () => {
    const report = await failed(set, records.filter((r) => r.repeat !== 2));
    expect(report).toEqual({ passed: false, lines: 'FAIL made-up: repeat 2 is missing from the recording' });
  });
  it('fails when the case file lost cases that have a recorded prompt', async () => {
    const report = await failed({ ...set, cases: set.cases.slice(0, 5) }, records);
    expect(report.passed).toBe(false);
    expect(report.lines).toMatch(/repeat 1 lacks cases 6, 7, 8.*\n.*repeat 2 lacks cases.*\n.*repeat 3 lacks cases/);
  });
  it('fails when one record is gone', async () => {
    const report = await failed(set, records.filter((r) => !(r.repeat === 3 && r.case === 7)));
    expect(report.passed).toBe(false);
  });
});
