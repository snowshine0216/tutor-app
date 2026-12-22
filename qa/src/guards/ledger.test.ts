// The parser of the frozen ledger, which legacy obligations and parity still read.
import { describe, expect, it } from 'vitest';
import { parseLedger } from './ledger';

const LEDGER = [
  '## Rules and enforcers',
  '',
  '| Id | Since | Mistake | Level | Enforcer |',
  '|---|---|---|---|---|',
  '| R1 | D13 | Pages called as functions | check | C4 |',
  '| R2 | D27 | Second paid explain call | test | test: web/src/check/view.test.ts :: exKey ignores n |',
  '| R3 | 12-10 | ">" read as "<" | eval | planned: T49 |',
].join('\n');

describe('parseLedger', () => {
  it('parses rows into id, level and enforcers', () => {
    expect(parseLedger(LEDGER)).toEqual([
      { id: 'R1', line: 5, level: 'check', enforcers: ['C4'] },
      { id: 'R2', line: 6, level: 'test', enforcers: ['test: web/src/check/view.test.ts :: exKey ignores n'] },
      { id: 'R3', line: 7, level: 'eval', enforcers: ['planned: T49'] },
    ]);
  });
  it('reads only lines that start with a row id; tolerates no spaces and two-digit ids', () => {
    expect(parseLedger('text | R5 | mid-line | x | C4 |\n|R10|a|b|check|C4|').map((r) => r.id)).toEqual(['R10']);
    expect(parseLedger('| R6  | a | b | check | C4 |')).toHaveLength(1);
  });
  it('reads a row without an enforcer cell as having none', () => {
    expect(parseLedger('| R1 | a | b | check |')[0].enforcers).toEqual([]);
  });
  it('splits enforcers on ;, trims them and drops empty ones', () => {
    expect(parseLedger('| R1 | a | b | check |  C4 ;  ; test: a.test.ts :: x  |')[0].enforcers).toEqual(['C4', 'test: a.test.ts :: x']);
  });
});
