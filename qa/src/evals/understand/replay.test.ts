import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import type { BrainProvider } from '../../../../backend/src/brain/types';
import { loadUnderstandCases } from './cases';
import { replayRecording } from './cli';
import { formatUnderstandReport } from './report';
import { runAll } from './runner';
import { scriptedUnderstandProvider } from './scripted-replies';
import { estimateUnderstandCny, liveRefusal, understandSpend, worstCaseCny } from './spend';
import type { UnderstandRecording } from './types';

const CASES_FILE = fileURLToPath(new URL('../../../evals/understand/cases.json', import.meta.url));
const loaded = loadUnderstandCases(CASES_FILE);
const temp = mkdtempSync(join(tmpdir(), 'understand-eval-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

const recordAll = async (): Promise<UnderstandRecording> => {
  const out = await runAll(loaded.sheets, scriptedUnderstandProvider(loaded.sheets));
  return { suite: 'understand', photoModel: 'qwen3.8-flash', talkModel: 'qwen3.8-flash', effort: 'low', sheets: out.sheets };
};

describe('understand eval replay and spend (REPLAY, SPEND)', () => {
  it('replays a full scripted recording in a temp directory and formats the report', { timeout: 60_000, meta: { guards: ['R403.10'] } }, async () => {
    const rec = await recordAll();
    const file = join(temp, 'replies.json');
    writeFileSync(file, JSON.stringify(rec, null, 2));
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as UnderstandRecording;
    const result = await replayRecording(loaded, parsed);
    expect(result.cases).toHaveLength(24);
    expect(result.problems).toEqual([]);
    const md = formatUnderstandReport(result.cases, result.photo, { mode: 'replay', spentCny: 0, problems: result.problems });
    expect(md).toContain('## Photo reading (apart from the talk)');
    expect(md).toContain('| me1 |');
  });

  it('rejects an out-of-date photo prompt digest and a missing reply', { timeout: 60_000, meta: { guards: ['R403.11'] } }, async () => {
    const rec = await recordAll();
    const stale: UnderstandRecording = { ...rec, sheets: rec.sheets.map((s, i) => i === 0 ? { ...s, photoPromptDigest: 'stale' } : s) };
    await expect(replayRecording(loaded, stale)).rejects.toThrow(/out of date.*photo prompt/);
    const missing: UnderstandRecording = { ...rec, sheets: rec.sheets.map((s, i) => i === 0 ? { ...s, photoCalls: [] } : s) };
    await expect(replayRecording(loaded, missing)).rejects.toThrow(/Missing recorded reply/);
  });

  it('refuses live spend without ALLOW_SPEND=1 or budget and charges missing usage at the worst case', { meta: { guards: ['R403.12'] } }, async () => {
    const est = estimateUnderstandCny(loaded, 'qwen3.8-flash', 7.1, new Date());
    expect(est.cny).toBeGreaterThan(0);
    expect(liveRefusal({ env: {}, envFileText: '', estimateCny: est.cny, budgetCny: 2 })).toMatch(/ALLOW_SPEND=1/);
    const req = { prompt: 'a'.repeat(200), effort: 'off' as const };
    const worst = worstCaseCny('qwen3.8-flash', req, 7.1, new Date());
    expect(worst).toBeGreaterThan(0);
    const underlying: BrainProvider = {
      id: 'qwen', model: 'qwen3.8-flash',
      complete: async () => ({ text: '{}', latencyMs: 1, usage: undefined as never }),
    };
    const tracked = understandSpend(underlying, 2, 7.1, () => new Date());
    await tracked.provider.complete(req);
    expect(tracked.spentCny()).toBeGreaterThan(0);
    const tight = understandSpend(underlying, 0.0000001, 7.1, () => new Date());
    await expect(tight.provider.complete({ prompt: 'a'.repeat(5000), effort: 'low' })).rejects.toThrow(/stopped at the budget/);
  });

  it('estimate and unapproved live CLI run without reading .env', { timeout: 30_000, meta: { guards: ['R403.13'] } }, () => {
    const cli = fileURLToPath(new URL('../run.ts', import.meta.url));
    const est = spawnSync(process.execPath, ['--import', 'tsx', cli, 'understand', '--mode', 'estimate'], {
      encoding: 'utf8', env: { PATH: process.env.PATH },
    });
    expect(est.status, est.stderr).toBe(0);
    expect(est.stdout).toContain('understand estimate: 24 questions, 6 pages');
    const refused = spawnSync(process.execPath, ['--import', 'tsx', cli, 'understand', '--mode', 'live', '--budget', '2'], {
      encoding: 'utf8', env: { PATH: process.env.PATH, ALLOW_SPEND: '0' },
    });
    expect(refused.status).toBe(1);
    expect(refused.stderr).toMatch(/ALLOW_SPEND=1/);
  });
});
