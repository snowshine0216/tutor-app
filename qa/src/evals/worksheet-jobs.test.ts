import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../../../backend/src/brain/fake';
import { replaySheets, runSheetCases } from './worksheet-jobs';
import { SHEET_CASES } from './worksheet-cases';
import type { Recorded } from './replies';

const reply = (pairs: Array<[number, number, number]>) => JSON.stringify({ items: pairs.map(([level, a, b]) => ({
  level, q_zh: a > b ? `${a} - ${b} = ?` : `${a} + ${b} = ?`, q_en: '', answer: String(a > b ? a - b : a + b), choices: [],
  check: { kind: 'arith', expr: a > b ? `${a}-${b}` : `${a}+${b}` }, hint_zh: '先看看个位。',
})), tip: { zh: '先看个位。', examples: [] } });
const add = (level: number, q: string, expr: string, answer: number) =>
  ({ level, q_zh: q, q_en: '', answer: String(answer), choices: [], check: { kind: 'arith', expr }, hint_zh: '先看看个位。' });
const variedAdds = JSON.stringify({ items: [
  add(1, '3 + 4 = ?', '3+4', 7), add(2, '□ + 5 = 11', '11-5', 6), add(3, '小猫有 7 条鱼，又得到 8 条，一共有几条？', '7+8', 15),
  add(4, '8 + 6 = ?', '8+6', 14), add(5, '□ + 9 = 17', '17-9', 8), add(6, '小兔有 9 个萝卜，又拔了 6 个，一共有几个？', '9+6', 15),
], tip: { zh: '先凑十。', examples: [] } });
const selection = SHEET_CASES.find((c) => c.kind === 'selection')!;
const now = () => new Date('2026-12-13T00:00:00Z');

describe('worksheet eval jobs (I3, T69)', () => {
  it('runs a dashboard selection through the app path, records the replies, and replay gives the same findings for free', async () => {
    const onlyAdds = variedAdds; // □ + 5 = 11 is checked as 11-5, but its printed form is addition
    const live = await runSheetCases([selection], fakeProvider([onlyAdds, onlyAdds]), { effort: 'low', now, fx: 7.1, budgetCny: 1 });
    expect(live.runs[0].error).toBeUndefined();
    expect(live.runs[0].findings.map((f) => f.check)).toEqual(['mistake-focus']);
    expect(live.recorded[0].calls.length).toBeGreaterThan(0);
    const replay = await replaySheets(live.recorded, SHEET_CASES, now);
    expect(replay[0].findings).toEqual(live.runs[0].findings);
  });
  it('stops before a new case once the budget is spent', async () => {
    const ok = reply([[1, 3, 4], [2, 12, 5], [3, 7, 5], [4, 14, 6], [5, 9, 7], [6, 15, 9]]);
    const r = await runSheetCases([selection, selection], fakeProvider([ok]), { effort: 'low', now, fx: 7.1, budgetCny: 0.000001 });
    expect(r.runs).toHaveLength(1);
    expect(r.stopped).toMatch(/budget/);
  });
  it('review #5: a second model starts from what the first one spent, so the budget covers the whole run', async () => {
    const ok = reply([[1, 3, 4], [2, 12, 5], [3, 7, 5], [4, 14, 6], [5, 9, 7], [6, 15, 9]]);
    const r = await runSheetCases([selection], fakeProvider([ok]), { effort: 'low', now, fx: 7.1, budgetCny: 1, spentCny: 1 });
    expect(r.runs).toHaveLength(0);
    expect(r.stopped).toMatch(/budget/);
  });
  it.each(['english-types-across-3-topics-18', 'english-types-across-2-topics-10'])(
    'T144: the production replies that lost the sheet now make a whole one: %s', { meta: { guards: ['R361.1'], cases: [
      'worksheet eval jobs (I3, T69) T144: the production replies that lost the sheet now make a whole one: english-types-across-3-topics-18', 'worksheet eval jobs (I3, T69) T144: the production replies that lost the sheet now make a whole one: english-types-across-2-topics-10'] } }, async (id) => {
      const committed = JSON.parse(readFileSync(new URL('../../evals/worksheet/replies.json', import.meta.url), 'utf8')) as Recorded[];
      const [run] = await replaySheets(committed.filter((r) => r.case === id), SHEET_CASES, now);
      expect(run.error).toBeUndefined();
      expect(run.findings.filter((f) => ['count', 'coverage', 'requirement-types'].includes(f.check))).toEqual([]);
    });
});
