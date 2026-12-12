import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../../../backend/src/brain/fake';
import { judgeReplayNotes, replayJudge, runJudge, type JudgeRecorded } from './judge-jobs';
import { readSheet, type LabelItem } from './labels';

const items: LabelItem[] = [
  { id: 'p01', kind: 'practice', source: 'a#1', show: 'L1 1+1=□' },
  { id: 'e01', kind: 'explain', source: 's01#1', show: '题目：7 + 6 =' },
];
const reply = '{"P1":{"ok":true},"P2":{"ok":true},"P3":{"ok":false,"why":"too easy"},"P4":{"ok":true},"E1":{"ok":true},"E2":{"ok":true},"E3":{"ok":true},"E4":{"ok":true}}';
const now = () => new Date('2026-12-12T03:00:00Z');

describe('runJudge: one judge call per item, each reply recorded', () => {
  it('gives every criterion of each item a verdict and records the calls', async () => {
    const r = await runJudge(items, () => fakeProvider([reply], 'qwen3.8-flash'), { effort: 'low', now, fx: 7.1 });
    expect(r.verdicts.map((v) => `${v.item} ${v.criterion} ${v.answer}`)).toEqual([
      'p01 P1 true', 'p01 P2 true', 'p01 P3 false', 'p01 P4 true', 'e01 E1 true', 'e01 E2 true', 'e01 E3 true', 'e01 E4 true',
    ]);
    expect(r.recorded.map((x) => x.item)).toEqual(['p01', 'e01']);
    expect(r.spentCny).toBeGreaterThan(0);
  });

  it('a failed call is no verdict for that item, and the run goes on', async () => {
    const r = await runJudge(items, () => fakeProvider([new Error('down')], 'qwen3.8-flash'), { effort: 'low', now, fx: 7.1 });
    expect(r.verdicts.every((v) => v.answer === null)).toBe(true);
    expect(r.errors).toEqual(['p01: down', 'e01: down']);
  });

  it('stops at the budget', async () => {
    const r = await runJudge(items, () => fakeProvider([reply], 'qwen3.8-flash'), { effort: 'low', now, fx: 7.1, budgetCny: 0.0000001 });
    expect(r.recorded).toHaveLength(1);
    expect(r.stopped).toMatch(/budget/);
  });

  it('T57 X3-12: replay refuses a different exercise under the same id', async () => {
    const r = await runJudge(items, () => fakeProvider([reply], 'qwen3.8-flash'), { effort: 'low', now, fx: 7.1 });
    expect(() => replayJudge([{ ...items[0], show: 'L1 9+9=□' }], r.recorded)).toThrow(/p01.*match/);
    expect(() => replayJudge([{ ...items[0], kind: 'explain' }], r.recorded)).toThrow(/p01.*match/);
    expect(() => replayJudge(items, r.recorded.map(({ inputHash: _hash, ...x }) => x))).toThrow(/match/);
    expect(() => replayJudge(items, r.recorded.map(({ promptHash: _hash, ...x }) => x))).toThrow(/match/);
  });

  it('a replay of the recorded replies gives the same verdicts', async () => {
    const r = await runJudge(items, () => fakeProvider([reply], 'qwen3.8-flash'), { effort: 'low', now, fx: 7.1 });
    expect(replayJudge(items, r.recorded)).toEqual(r.verdicts);
  });
});

describe('T57 X3-12: verified historical judge recording', () => {
  it('replays the original content and reports the changed E3 prompt', () => {
    const base = new URL('../../evals/practice/', import.meta.url);
    const sheet = readSheet(readFileSync(new URL('labels.yaml', base), 'utf8'));
    const recorded = JSON.parse(readFileSync(new URL('judge-live-20261212-220f040-qwen-low.replies.json', base), 'utf8')) as JudgeRecorded[];
    expect(replayJudge(sheet.items, recorded)).toHaveLength(88);
    const notes = judgeReplayNotes(sheet.items, recorded);
    expect(notes).toHaveLength(8);
    expect(notes.every((note) => note.includes('historical') && note.includes('recorded rubric'))).toBe(true);
    expect(() => replayJudge([{ ...sheet.items[0], show: 'different exercise' }], recorded)).toThrow(/match/);
  });
});
