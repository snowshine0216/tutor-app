// The base comparison shared by C5 and grade preparation.
import { describe, expect, it } from 'vitest';
import { CHANGES_PATH } from './change-list';
import { FILE, testSource } from './fixture';
import { isGuardInput, judgeCandidate } from './judge';

const source = (text: string) => [{ path: FILE, text }];
const legacy = [
  { path: 'docs/qa/corrections.md', text: `| R1 | d | m | test | test: ${FILE} :: keeps it |` },
  { path: 'qa/correction-cases.json', text: JSON.stringify([{ id: 'R1', ref: `test: ${FILE} :: keeps it`, names: ['keeps it'] }]) },
];

describe('judging a candidate against the reviewed base', () => {
  it('reads code, the ledger and its bindings from the base, and nothing else', () => {
    expect([FILE, 'docs/qa/corrections.md', 'qa/correction-cases.json'].map(isGuardInput)).toEqual([true, true, true]);
    expect(['docs/qa/playbook.md', 'qa/feature-map.yaml'].map(isGuardInput)).toEqual([false, false]);
  });

  it('is UNPROVEN without a base and still extracts the candidate', () => {
    const judged = judgeCandidate(undefined, source(testSource('keeps it', "'R1.1'")));
    expect(judged).toMatchObject({ problems: [expect.stringContaining('UNPROVEN')], notes: [] });
    expect(judged.candidate.guards.map((g) => g.key)).toEqual(['R1.1']);
  });

  it('lets a reviewed change entry excuse a legacy membership', () => {
    const entry = `export const CHANGES = [{ from: 'R1 ${FILE} :: keeps it', to: null, reason: 'r', decision: 'd' }];`;
    const base = [...legacy, ...source("it('keeps it', () => { expect(1).toBe(1); });")];
    expect(judgeCandidate(base, []).problems).toHaveLength(1);
    expect(judgeCandidate(base, [{ path: CHANGES_PATH, text: entry }]).problems).toEqual([]);
  });
});
