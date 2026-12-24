import { describe, expect, it } from 'vitest';
import { CARRIED_ROWS, type CarriedRow } from './letter-carried.data';
import { transcript, type SavedAnswer } from './letter-transcript';

const TOOL_ASK_RE = /The blanks? (?:is|are) the letters? "[A-Z, ]+"\. Right\?/;

const runRow = async (row: CarriedRow) => {
  const s = transcript({
    sentence: row.sentence,
    answer: row.key,
    accepted: row.accepted ?? [],
    evidence: row.clue ?? '',
    hasNext: row.hasNext,
  });
  let lines: readonly string[] = [];
  for (const step of row.steps) {
    const res = typeof step === 'string' ? s.say(step) : await s.check(step.tool);
    if (typeof step !== 'string') {
      const m = TOOL_ASK_RE.exec(res.text);
      if (m) s.noteBotTurn(m[0]);
    }
    lines = [...lines, res.text];
  }
  return { saved: s.saved(), lines };
};

const checkSaved = (row: CarriedRow, saved: readonly SavedAnswer[]) => {
  if (row.saved === 'none') {
    expect(saved, `${row.id} should save nothing`).toEqual([]);
    return;
  }
  if (row.saved === 'noWrong') {
    expect(saved.every((x) => x.right), `${row.id} should save no wrong answer`).toBe(true);
    return;
  }
  if (row.saved === 'right') {
    expect(saved.length, `${row.id} should save right`).toBeGreaterThanOrEqual(1);
    expect(saved.every((x) => x.right), `${row.id} should have no wrong save`).toBe(true);
    return;
  }
  const wrongs = saved.filter((x) => !x.right).map((x) => x.answer.toLowerCase());
  expect(wrongs, `${row.id} should save confirmed wrong "${row.saved.wrong}"`).toEqual([row.saved.wrong]);
};

describe('T112 carried-over cases from spec §11 and both T113 reviews', () => {
  it.each(CARRIED_ROWS)('$id [$group]: $sentence ($key)', async (row) => {
    const { saved, lines } = await runRow(row);
    checkSaved(row, saved);
    if (row.line && row.saved !== 'noWrong') {
      const idx = row.lineAt ?? 0;
      expect(lines[idx] ?? '', `${row.id} line[${idx}]`).toMatch(row.line);
    }
  });
});
