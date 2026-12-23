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
const set = committed('cases.json') as { notes: Array<{ subject: string }>; cases: Array<{ id: number; subject: string }> };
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
  it('fails when a whole repeat is gone from the recording', { meta: { guards: ['R247.1'] } }, async () => {
    const report = await failed(set, records.filter((r) => r.repeat !== 2));
    expect(report).toEqual({ passed: false, lines: 'FAIL made-up: repeat 2 is missing from the recording' });
  });
  it('fails when the case file lost cases that have a recorded prompt', { meta: { guards: ['R247.2'] } }, async () => {
    const report = await failed({ ...set, cases: set.cases.slice(0, 5) }, records);
    expect(report.passed).toBe(false);
    expect(report.lines).toMatch(/repeat 1 lacks cases 6, 7, 8.*\n.*repeat 2 lacks cases.*\n.*repeat 3 lacks cases/);
  });
  it('fails when one record is gone', { meta: { guards: ['R247.3'] } }, async () => {
    const report = await failed(set, records.filter((r) => !(r.repeat === 3 && r.case === 7)));
    expect(report.passed).toBe(false);
  });
  it('fails when cases with a recorded prompt are no longer asked, because their notes are gone', { meta: { guards: ['R242.10'] } }, async () => {
    // With no English note these cases are rightly not asked, and with no right note expected the bar is still met.
    const english = set.cases.filter((c) => c.subject === 'english').map((c) => c.id);
    const cases = { notes: set.notes.filter((n) => n.subject !== 'english'), cases: set.cases.map((c) => (c.subject === 'english' ? { ...c, right: [] } : c)) };
    const missing = [1, 2, 3].map((k) => `FAIL made-up: repeat ${k} did not ask cases ${english.join(', ')}`).join('\n');
    const unused = [1, 2, 3].flatMap((k) => english.map((id) => `${id} (repeat ${k})`)).join(', ');
    expect(await failed(cases, records)).toEqual({ passed: false, lines: `${missing}\nFAIL made-up: recorded picks no case uses: ${unused}` });
    expect(await failed(cases, records.filter((r) => !english.includes(r.case)))).toEqual({ passed: false, lines: missing });
  });
  it('fails when the recording holds a pick no case uses: of a removed case, a second one, or a fourth repeat', { meta: { guards: ['R242.12'] } }, async () => {
    const { 16: _hash, ...others } = committed('prompts.json');
    file('prompts.json', others); // the case and its hash are removed together, its three picks are left
    const removed = await failed({ ...set, cases: set.cases.filter((c) => c.id !== 16) }, records);
    file('prompts.json', committed('prompts.json'));
    expect(removed).toEqual({ passed: false, lines: 'FAIL made-up: recorded picks no case uses: 16 (repeat 1), 16 (repeat 2), 16 (repeat 3)' });
    const first = records.find((r) => r.repeat === 1 && r.case === 1)!;
    const second = { ...first, calls: [{ ...first.calls[0], text: '{"items":[{"i":0,"notes":[2]}]}' }] } as PickRecord;
    expect(await failed(set, [...records, second])).toEqual({ passed: false, lines: 'FAIL made-up: recorded picks no case uses: 1 (repeat 1)' });
    expect((await failed(set, [...records, { ...first, repeat: 4 }])).lines).toContain('recorded picks no case uses: 1 (repeat 4)');
  });
  it('fails when a record answers for another case, by swapped numbers or a second case with the same question', { meta: { guards: ['R242.16'] } }, async () => {
    const swap = new Map([[1, 2], [2, 1]]);
    const swapped = await failed(set, records.map((r) => (r.repeat === 1 ? { ...r, case: swap.get(r.case) ?? r.case } : r)));
    expect(swapped.passed).toBe(false);
    const hashes = committed('prompts.json');
    file('prompts.json', { ...hashes, 99: hashes[1] });
    const twin = records.filter((r) => r.case === 1).map((r) => ({ ...r, case: 99, calls: [{ ...r.calls[0], text: 'nothing to read' }] }));
    const unread = await failed({ ...set, cases: [...set.cases, { ...set.cases.find((c) => c.id === 1)!, id: 99 }] }, [...records, ...twin]);
    file('prompts.json', hashes);
    expect(unread.passed).toBe(false);
  });
  it('fails when the recording holds a record with another label or more than one call', { meta: { guards: ['R242.15'] } }, async () => {
    const { 16: _hash, ...others } = committed('prompts.json');
    file('prompts.json', others); // the picks of the removed case are kept under another label
    const relabelled = records.map((r) => (r.case === 16 ? { ...r, set: 'private' as const } : r));
    const removed = await failed({ ...set, cases: set.cases.filter((c) => c.id !== 16) }, relabelled);
    file('prompts.json', committed('prompts.json'));
    expect(removed).toEqual({ passed: false, lines: 'FAIL made-up: recorded picks no case uses: 16 (repeat 1), 16 (repeat 2), 16 (repeat 3)' });
    const [first, ...rest] = records;
    const twice = { ...first, calls: [...first.calls, ...first.calls] };
    expect(await failed(set, [twice, ...rest])).toEqual({ passed: false, lines: `FAIL made-up: recorded picks no case uses: ${first.case} (repeat ${first.repeat})` });
  });
});
