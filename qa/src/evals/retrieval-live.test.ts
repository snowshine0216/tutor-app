// F08: the live note-pick eval (fake provider, no network): one call a case, guards, fallbacks and replay. The budget is in retrieval-budget.test.ts.
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../../../backend/src/brain/fake';
import { OFFLINE } from '../proof-coverage';
import type { BrainProvider } from '../../../backend/src/brain/types';
import { setSchema } from './retrieval';
import { parseRetrievalArgs } from './retrieval-args';
import { promptsOf } from './retrieval-gate';
import { longNotePrompt, questionsOf } from './retrieval-jobs';
import { runLive } from './retrieval-live';
import { replayPicks } from './retrieval-replay';
import { resultsOf } from './retrieval-score';
import { args, edges, good, hidden, made, notes, one, reply } from './retrieval-fixture';
import { recordingFor, retrievalReport } from './retrieval-run';

const long = await longNotePrompt();
describe('retrieval arguments', () => {
  it('reads the run’s options and has none for batches: a call asks one question, as the app does', () => {
    expect(args()).toMatchObject({ mode: 'live', repeats: 1, budgetCny: 5 });
    expect(args('--repeats', '3', '--cases', 'a.json', '--private-cases', 'b.json'))
      .toMatchObject({ repeats: 3, cases: 'a.json', privateCases: 'b.json' });
    expect(parseRetrievalArgs(['retrieval'])).toMatchObject({ mode: 'replay' });
    for (const bad of [['--batch', '6'], ['--repeats', '1.5'], ['--budget', '0'], ['--mode', 'x'], ['--nope']]) {
      expect(() => parseRetrievalArgs(['retrieval', ...bad])).toThrow(/Usage/);
    }
  });
  it('lists every case of every set once a repeat', () => {
    expect(questionsOf([made, hidden], 2).map((q) => [q.repeat, q.from.name, q.asked.id]))
      .toEqual([1, 2].flatMap((r) => [...[1, 2, 3, 4, 5].map((id) => [r, 'made-up', id]), [r, 'private', 9]]));
  });
});

describe('live note-pick eval', () => {
  it('prints the estimate before it refuses, and opens no provider without ALLOW_SPEND or within budget', async () => {
    const a = edges(good(), {});
    await expect(runLive([made], args(), a.edges)).rejects.toThrow(/ALLOW_SPEND/);
    expect(a.log[0]).toMatch(/4 calls .*estimated ¥0\.0\d+ \(budget ¥5\)/);
    const b = edges(good());
    await expect(runLive([made], parseRetrievalArgs(['retrieval', '--mode', 'live', '--budget', '0.001']), b.edges)).rejects.toThrow(/over the budget/);
    expect([a.open.mock.calls.length, b.open.mock.calls.length]).toEqual([0, 0]);
  });
  it('scores every repeat of each set through the app’s prompt and parser', async () => {
    const provider = good();
    const r = await runLive([made], args(), edges(provider).edges);
    expect(provider.calls).toHaveLength(4); // the english case has no notes, so it is not asked
    expect(provider.calls[0].prompt).toContain('"title":"凑十法"');
    expect(r.results[0]).toMatchObject({ set: 'made-up', repeat: 1, fellBack: [], gaps: [],
      score: { found: 3, right: 3, unrelated: 0, nothing: 2, none: 2, failing: [] },
      usage: { calls: 4, inputTokens: 4000, outputTokens: 2000, averageMs: 1234, longestMs: 1234 } });
    expect(r.spentCny).toBeGreaterThan(0);
  });
  it('falls back to the keyword search on an error or a reply slower than the app’s limit, and names the cases', async () => {
    const fast = good();
    const slow: BrainProvider = { ...fast, complete: async (req) => ({ ...(await fast.complete(req)), latencyMs: 20_000 }) };
    expect((await runLive([made], args(), edges(slow).edges)).results[0].fellBack).toEqual([1, 2, 3, 4]);
    const down = await runLive([made], args(), edges(fakeProvider([new Error('down')])).edges);
    expect(down.results[0]).toMatchObject({ fellBack: [1, 2, 3, 4], score: { found: 0 } });
  });
  it('keeps private replies apart, and replays both files to the same scores', async () => {
    const r = await runLive([made, hidden], args('--repeats', '2'), edges(fakeProvider([reply([1])])).edges);
    expect(r.records.map((x) => x.set)).toEqual([...Array(4).fill('made-up'), 'private', ...Array(4).fill('made-up'), 'private']);
    const again = await replayPicks([made, hidden], r.records);
    expect(again.map((x) => [x.set, x.repeat, x.score, x.unrecorded])).toEqual(r.results.map((x) => [x.set, x.repeat, x.score, []]));
  });
  it('reports a case whose question changed as not recorded', async () => {
    const r = await runLive([made], args(), edges(good()).edges);
    const changed = { ...made, set: { ...made.set, cases: made.set.cases.map((c) => (c.id === 2 ? { ...c, question: '新题目' } : c)) } };
    const [again] = await replayPicks([changed], r.records);
    expect(again.unrecorded).toEqual([2]);
    expect(again.gaps.join()).toMatch(/not recorded/);
  });
  it('fails a committed recording with a reply the app cannot use, though the keyword search alone meets the bar', { meta: { guards: ['R242.1'] } }, async () => {
    const sums = setSchema.parse({ notes, cases: [one(1, '8 + 5 =', ['M1'])] });
    const { records } = await runLive([{ name: 'made-up', set: sums }], args(), edges(fakeProvider([reply([1])])).edges);
    const broken = records.map((r) => ({ ...r, calls: [{ text: 'nope', latencyMs: 1, usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 } }] }));
    const dir = mkdtempSync(join(tmpdir(), 'picks-'));
    const file = (name: string, value: unknown) => { writeFileSync(join(dir, name), JSON.stringify(value)); return join(dir, name); };
    try {
      const report = await retrievalReport(file('cases.json', sums), join(dir, 'absent.json'), file('replies.json', broken));
      expect(report.results[0]).toMatchObject({ gaps: [], fellBack: [1] });
      expect(report.passed).toBe(false);
      expect(report.lines.join('\n')).toContain('FAIL made-up: a recorded pick was not used');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('names a case that should have asked the model and never did', { meta: { guards: ['R242.2'] } }, () => {
    const planned = questionsOf([made], 1);
    const done = planned.map((question) => ({ question, got: [], fellBack: false, unrecorded: false, rows: [], latencies: [], cny: 0 }));
    expect(resultsOf(planned, done, 7)[0].unasked).toEqual([1, 2, 3, 4]); // case 5's subject has no notes to ask about
  });
  it('fails when the committed recording is absent or has no made-up records, naming the file', { meta: { guards: ['R242.3'] } }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'picks-'));
    const file = (name: string, value: unknown) => { writeFileSync(join(dir, name), JSON.stringify(value)); return join(dir, name); };
    const { records } = await runLive([hidden], args(), edges(fakeProvider([reply([1])])).edges);
    try {
      const cases = file('cases.json', made.set);
      for (const recording of [join(dir, 'gone.json'), file('empty.json', []), file('private-only.json', records)]) {
        const report = await retrievalReport(cases, join(dir, 'absent.json'), recording);
        expect(report.passed).toBe(false);
        expect(report.lines).toContain(`FAIL made-up: no recorded picks in ${recording}`);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('gives information only for a named case set, which the run verify makes cannot reach', { meta: { guards: ['R242.4'] } }, () => {
    const recordingOf = (...more: string[]) => recordingFor(parseRetrievalArgs(['retrieval', ...more]));
    expect(recordingOf(...OFFLINE.retrieval)).toMatch(/qa\/evals\/retrieval\/replies\.json$/);
    expect(recordingOf('--private-cases', 'p.json')).toBe(recordingOf());
    expect(recordingOf('--cases', 'mine.json')).toBeNull();
  });
  const sums = setSchema.parse({ notes, cases: [one(1, '8 + 5 =', ['M1'])] });
  const sha = (text: string) => createHash('sha256').update(text).digest('hex');
  // One recorded pick for the one case, with the prompt hashes the report finds beside it.
  const gateOn = async (said: string, hashes?: (prompt: string) => object) => {
    const provider = fakeProvider([said]);
    const { records } = await runLive([{ name: 'made-up', set: sums }], args('--repeats', '3'), edges(provider).edges);
    const dir = mkdtempSync(join(tmpdir(), 'picks-'));
    const file = (name: string, value: unknown) => { writeFileSync(join(dir, name), JSON.stringify(value)); return join(dir, name); };
    try {
      if (hashes) file('prompts.json', hashes(provider.calls[0].prompt));
      return await retrievalReport(file('cases.json', sums), join(dir, 'absent.json'), file('replies.json', records));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  const asRecorded = (prompt: string) => ({ 1: sha(prompt), 'long-note': long });
  it('fails when a case did not get the notes its recorded reply names', { meta: { guards: ['R242.5'] } }, async () => {
    expect((await gateOn(reply([1]), asRecorded)).passed).toBe(true);
    const report = await gateOn(reply([1, 99]), asRecorded); // 99 is no note: the app can only drop it
    expect(report.passed).toBe(false);
    expect(report.lines.join('\n')).toContain('FAIL made-up: cases 1 did not get the notes of their recorded reply');
  });
  it('fails a complete, used recording only for missing the bar', { meta: { guards: ['R251.3'] } }, async () => {
    const report = await gateOn(reply([2]), asRecorded); // the wrong note
    expect(report.lines.filter((l) => l.startsWith('FAIL'))).toEqual(['FAIL made-up: the recorded picks do not meet the bar']);
  });
  it('fails when today’s pick prompt is not the recorded one, or the hashes are missing', { meta: { guards: ['R242.6'] } }, async () => {
    const changed = await gateOn(reply([1]), (prompt) => ({ 1: sha(prompt + ' '), 'long-note': long }));
    expect(changed.passed).toBe(false);
    expect(changed.lines.join('\n')).toContain('FAIL made-up: the pick prompt of cases 1 changed: record the picks again');
    const missing = await gateOn(reply([1]));
    expect(missing.passed).toBe(false);
    expect(missing.lines.join('\n')).toMatch(/FAIL made-up: no prompt hashes in .*prompts\.json/);
  });
  it('fails when what the prompt takes from a long note changed, which no short made-up note shows', { meta: { guards: ['R242.7'] } }, async () => {
    const report = await gateOn(reply([1]), (prompt) => ({ 1: sha(prompt), 'long-note': sha('another prompt') }));
    expect(report.passed).toBe(false);
    expect(report.lines.join('\n')).toContain('FAIL made-up: the pick prompt of a long note changed: record the picks again');
  });
  it('lets the offline report pass on a recording that meets the bar', async () => {
    const script = [reply([1]), reply([2]), reply([]), reply([3])];
    const perfect = fakeProvider([...script, ...script, ...script]);
    const { records } = await runLive([made], args('--repeats', '3'), edges(perfect).edges);
    const dir = mkdtempSync(join(tmpdir(), 'picks-'));
    const file = (name: string, value: unknown) => { writeFileSync(join(dir, name), JSON.stringify(value)); return join(dir, name); };
    try {
      const hashes = Object.fromEntries(perfect.calls.slice(0, 4).map((c, i) => [i + 1, sha(c.prompt)]));
      file('prompts.json', { ...hashes, 'long-note': long });
      expect(promptsOf(records)).toEqual(hashes);
      const report = await retrievalReport(file('cases.json', made.set), join(dir, 'absent.json'), file('replies.json', records));
      expect(report.passed).toBe(true);
      expect(report.lines.join('\n')).toMatch(/made-up #1: right notes found 3\/3.*bar met[\s\S]*made-up #3: right notes found 3\/3.*bar met/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
