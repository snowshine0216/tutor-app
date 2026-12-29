import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import type { BrainProvider, CompleteRequest } from '../../../../backend/src/brain/types';
import { pickPrompt } from '../../../../backend/src/brain/pick-prompt';
import { entriesForSheet, loadExplainCases } from './cases';
import { replayAllSheets } from './cli';
import { formatExplainReport } from './report';
import { digestOf, runSheetLive } from './runner';
import { estimateExplainCny, explainSpend, liveRefusal } from './spend';
import type { ExplainRecording, ExplainSheetDef } from './types';

const CASES_FILE = fileURLToPath(new URL('../../../evals/explain/cases.json', import.meta.url));
const loaded = loadExplainCases(CASES_FILE);
const temp = mkdtempSync(join(tmpdir(), 'explain-eval-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

const okUsage = { inputTokens: 20, outputTokens: 20, cachedInputTokens: 0 };

const explainTextFor = (sheet: ExplainSheetDef, overrides: Record<string, Record<string, string>> = {}) => JSON.stringify({
  items: sheet.cases.map((c, i) => ({
    i,
    explain_zh: c.noteSign
      ? `看看你写的 ${c.student || '空白'}。我们用${c.noteSign}。答案是 ${c.correct}。加油！`
      : `看看你写的 ${c.student || '空白'}。仔细看题目。答案是 ${c.correct}。加油！`,
    hint_zh: '先想第一步是什么？',
    ...(overrides[c.id] ?? {}),
  })),
});

const pickAnswerMap = (dropPickIds: ReadonlySet<string>) =>
  new Map(loaded.sheets.flatMap((s) => {
    const entries = entriesForSheet(loaded.notes, s);
    const offered = entries.filter((e) => e.subject === s.subject).map(({ id, topic, note }) => ({ id, title: topic, body: note }));
    return s.cases.map((c) => [
      digestOf(pickPrompt(s.subject, offered, { question: c.question, skill: c.skill })),
      dropPickIds.has(c.id) || c.expectedNoteId === null ? [] : [c.expectedNoteId],
    ] as const);
  }));

const scriptedProvider = (explainOverrides: Record<string, Record<string, string>> = {}, dropPickIds: ReadonlySet<string> = new Set()): BrainProvider => {
  const pickAnswers = pickAnswerMap(dropPickIds);
  return {
    id: 'deepseek', model: 'deepseek-flash',
    complete: async (req: CompleteRequest) => {
      const pick = pickAnswers.get(digestOf(req.prompt));
      if (pick) return { text: JSON.stringify({ items: [{ i: 0, notes: pick }] }), latencyMs: 5, usage: okUsage };
      const sheet = loaded.sheets.find((s) => req.prompt.includes(JSON.stringify(s.cases[0].question)))!;
      return { text: explainTextFor(sheet, explainOverrides), latencyMs: 10, usage: okUsage };
    },
  };
};

const recordAll = async (explainOverrides: Record<string, Record<string, string>> = {}, dropPickIds: ReadonlySet<string> = new Set()): Promise<ExplainRecording> => {
  const provider = scriptedProvider(explainOverrides, dropPickIds);
  const sheets = await loaded.sheets.reduce<Promise<ExplainRecording['sheets']>>(async (accP, sheet) => {
    const acc = await accP;
    const r = await runSheetLive(sheet, loaded.notes, provider, 'low', () => new Date());
    return [...acc, r.recorded];
  }, Promise.resolve([]));
  return { suite: 'explain', model: 'deepseek-flash', effort: 'low', sheets };
};

describe('explain eval replay and spend (REPLAY, SPEND)', () => {
  it('replays a full scripted recording in a temp directory and formats the full report', { meta: { guards: ['R374.13'] } }, async () => {
    const rec = await recordAll({ mz1: { hint_zh: '答案是 5。' } });
    const file = join(temp, 'replies.json');
    writeFileSync(file, JSON.stringify(rec, null, 2));
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as ExplainRecording;
    const result = await replayAllSheets(loaded, parsed);
    expect(result.problems).toEqual([]);
    expect(result.cases).toHaveLength(20);
    const md = formatExplainReport(result.cases, { mode: 'replay', spentCny: 0, problems: result.problems });
    expect(md).toContain('## Totals by subject');
    expect(md).toContain('## Totals by note kind');
    expect(md).toContain('Telling notes with sign shown:');
    expect(md).toContain('Regular notes with sign shown:');
    expect(md).toContain('## Removed hints (info only)');
    expect(md).toContain('mz1 (hint_zh)');
    expect(md).toContain('| zh4 |');
  });

  it('rejects an out-of-date pick or explain prompt digest', { meta: { guards: ['R374.14'] } }, async () => {
    const rec = await recordAll();
    const badPick: ExplainRecording = {
      ...rec,
      sheets: rec.sheets.map((s, k) => (k === 0 ? { ...s, pickCalls: s.pickCalls.map((p, i) => (i === 0 ? { ...p, promptDigest: 'stale' } : p)) } : s)),
    };
    await expect(replayAllSheets(loaded, badPick)).rejects.toThrow(/out of date.*pick prompt/);

    const badExplain: ExplainRecording = {
      ...rec,
      sheets: rec.sheets.map((s, k) => (k === 0 ? { ...s, explainPromptDigest: 'stale' } : s)),
    };
    await expect(replayAllSheets(loaded, badExplain)).rejects.toThrow(/out of date.*explain prompt/);
  });

  it('fails replay on each of checks 1 to 4', { meta: { guards: ['R374.15'] } }, async () => {
    const [base, threeWrong, badCalc, badClaim, badHint] = await Promise.all([
      recordAll(),
      recordAll({}, new Set(['mz1', 'mz2', 'mz3'])),
      recordAll({ mz1: { explain_zh: '13 - 8 = 6。' } }),
      recordAll({ mz3: { explain_zh: '我们学过双胞胎法。答案是 13。' } }),
      recordAll({ zh2: { hint_zh: '偏旁就是三点水哦。' } }),
    ]);
    const check = async (rec: ExplainRecording, tag: string) =>
      expect((await replayAllSheets(loaded, rec)).problems.some((p) => p.includes(tag)), tag).toBe(true);
    await Promise.all([check(threeWrong, 'note-pick'), check(badCalc, 'calc-or-empty'), check(badClaim, 'learned-claim'), check(badHint, 'hint-leak')]);
    expect((await replayAllSheets(loaded, base)).problems).toEqual([]);
  });

  it('refuses live spend without ALLOW_SPEND=1 or budget and stops before exceeding cap', { meta: { guards: ['R374.16'] } }, async () => {
    const est = estimateExplainCny(loaded, 'deepseek-flash', 7.2, new Date());
    expect(est.cny).toBeGreaterThan(0);
    expect(liveRefusal({ env: {}, envFileText: '', estimateCny: est.cny, budgetCny: 2 })).toMatch(/ALLOW_SPEND=1/);
    expect(liveRefusal({ env: { ALLOW_SPEND: '1' }, envFileText: '', estimateCny: est.cny, budgetCny: 0.0001 })).toMatch(/budget/);

    const calls: string[] = [];
    const underlying: BrainProvider = {
      id: 'deepseek', model: 'deepseek-flash',
      complete: async (req) => { calls.push(req.prompt); return { text: '{}', latencyMs: 1, usage: okUsage }; },
    };
    const tracked = explainSpend(underlying, 0.0001, 7.2, () => new Date());
    await expect(tracked.provider.complete({ prompt: 'a'.repeat(5000), effort: 'low' })).rejects.toThrow(/stopped at the budget/);
    expect(calls).toHaveLength(0);
  });

  it('estimate and unapproved live CLI run without reading .env', { timeout: 30_000, meta: { guards: ['R374.17'] } }, () => {
    const cli = fileURLToPath(new URL('../run.ts', import.meta.url));
    const est = spawnSync(process.execPath, ['--import', 'tsx', cli, 'explain', '--mode', 'estimate'], {
      encoding: 'utf8', env: { PATH: process.env.PATH },
    });
    expect(est.status, est.stderr).toBe(0);
    expect(est.stdout).toContain('explain estimate: 20 questions, 5 sheets');

    const refused = spawnSync(process.execPath, ['--import', 'tsx', cli, 'explain', '--mode', 'live', '--budget', '2'], {
      encoding: 'utf8', env: { PATH: process.env.PATH, ALLOW_SPEND: '0' },
    });
    expect(refused.status).toBe(1);
    expect(refused.stderr).toMatch(/ALLOW_SPEND=1/);
  });

  it('a live run without --budget stops before anything is read or called', { timeout: 30_000, meta: { guards: ['R374.29'] } }, () => {
    const cli = fileURLToPath(new URL('../run.ts', import.meta.url));
    // No approval here either, so an old build could not have reached a provider: only the reason differs.
    const run = spawnSync(process.execPath, ['--import', 'tsx', cli, 'explain', '--mode', 'live'], {
      encoding: 'utf8', env: { PATH: process.env.PATH, ALLOW_SPEND: '0' },
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/needs --budget/);
  });
});
