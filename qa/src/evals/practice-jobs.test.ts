import { describe, expect, it } from 'vitest';
import { fakeProvider } from '../../../backend/src/brain/fake';
import { replayPractice, runPracticeJobs, type PracticeJob } from './practice-jobs';

const item = (level: number, expr: string, answer: number) => ({ level, q_zh: `第${level}题 ${expr}`, q_en: '', answer, check: { kind: 'arith', expr }, choices: [], hint_zh: '先凑十。' });
const SET = JSON.stringify({
  tip: { zh: '凑十法', examples: ['9 + 4 → 9 + 1 = 10，10 + 3 = 13'], mistake: '9 + 4 = 12' },
  items: [item(1, '9+2', 11), item(2, '8+3', 11), item(3, '7+5', 12), item(4, '9+6', 15), item(5, '8+7', 15), item(6, '9+9', 17)],
});
const PRACTICE: PracticeJob = { id: '20以内的进位加法#1', kind: 'practice', practice: { subject: 'math', skill: '20以内的进位加法' } };
const EXPLAIN: PracticeJob = { id: 's01', kind: 'explain', explain: { subject: 'math', items: [{ question: '7 + 6 =', student: '12', correct: '13' }] } };
const EXPLAINED = JSON.stringify({ items: [{ i: 0, explain_zh: '你写的 12 差一点。7 再加 6 个。先凑成 10，再加 3。7 + 6 = 13。答案是 13，加油！', hint_zh: '7 加几得 10？' }] });
const now = () => new Date('2026-12-11T03:00:00Z'); // off-peak

describe('runPracticeJobs: the app\'s own practice and explain path, each reply recorded and checked', () => {
  it('checks what the model sent (a wrong answer key is a finding even though the app drops the question)', async () => {
    const r = await runPracticeJobs([{ job: PRACTICE, provider: () => fakeProvider([SET]) }], { effort: 'low', now, fx: 7.1 });
    expect(r.runs[0]).toMatchObject({ id: PRACTICE.id, kind: 'practice', model: 'deepseek-flash', effort: 'low' });
    expect(r.runs[0].findings.map((f) => f.check).sort()).toEqual(['calculator', 'count']);
    expect(r.recorded[0].calls).toHaveLength(2);
    expect(r.spentCny).toBeGreaterThan(0);
  });

  it('runs explain jobs through explainItems', async () => {
    const r = await runPracticeJobs([{ job: EXPLAIN, provider: () => fakeProvider([EXPLAINED]) }], { effort: 'low', now, fx: 7.1 });
    expect(r.runs[0]).toMatchObject({ kind: 'explain', findings: [] });
  });

  it('an unreadable reply is retried once, as in the app; two unreadable replies are an error run', async () => {
    const r = await runPracticeJobs([{ job: PRACTICE, provider: () => fakeProvider(['no json', 'still none']) }], { effort: 'low', now, fx: 7.1 });
    expect(r.recorded[0].calls).toHaveLength(2);
    expect(r.runs[0].error).toMatch(/JSON/);
    expect(r.runs[0].findings.map((f) => f.check)).toEqual(['unparsed']);
  });

  it.each([PRACTICE, EXPLAIN])('T57 X3-2: no retry after the $kind reply reaches the budget', async (job) => {
    const p = fakeProvider(['not json', job.kind === 'practice' ? SET : EXPLAINED]);
    const r = await runPracticeJobs([{ job, provider: () => p }], { effort: 'low', now, fx: 7.1, budgetCny: 1e-9 });
    expect(p.calls).toHaveLength(1);
    expect(r.recorded[0].calls).toHaveLength(1);
    expect(r.runs[0].error).toMatch(/budget/);
    expect(r.stopped).toMatch(/budget/);
  });

  it('stops at the budget before the next call', async () => {
    const jobs = [PRACTICE, PRACTICE].map((job) => ({ job, provider: () => fakeProvider([SET]) }));
    const r = await runPracticeJobs(jobs, { effort: 'low', now, fx: 7.1, budgetCny: 0.000001 });
    expect(r.runs).toHaveLength(1);
    expect(r.stopped).toMatch(/budget/);
  });
});

describe('replayPractice: a live run\'s recorded replies, re-checked for free', () => {
  it('gives the same findings as the live run', async () => {
    const live = await runPracticeJobs([{ job: PRACTICE, provider: () => fakeProvider([SET]) }], { effort: 'low', now, fx: 7.1 });
    expect(replayPractice(live.recorded).map((r) => r.findings)).toEqual(live.runs.map((r) => r.findings));
  });
});
