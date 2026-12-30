import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { truthOf } from '@tutor/shared';
import type { BrainProvider } from '../../../../backend/src/brain/types';
import { makePagesWith, noPicture } from '../understand/pages';
import { loadLongPageCases, validateLongPageCases } from './cases';
import { checkLongPageSheet, normalizeText } from './checks';
import { replayRecording } from './cli';
import { formatLongPageReport } from './report';
import { runAll } from './runner';
import { scriptedLongPageProvider } from './scripted-replies';
import { estimateLongPageCny, liveRefusal, longPageSpend } from './spend';
import type { LongPageRecording } from './types';

const CASES_FILE = fileURLToPath(new URL('../../../evals/long-page/cases.json', import.meta.url));
const SCRIPT_FILE = fileURLToPath(new URL('../../../evals/long-page/make-pages.py', import.meta.url));
const loaded = loadLongPageCases(CASES_FILE);

const recordAll = async (finishReason = 'stop'): Promise<LongPageRecording> => {
  const out = await runAll(loaded.sheets, scriptedLongPageProvider(loaded.sheets, finishReason), noPicture);
  return { suite: 'long-page', photoModel: 'qwen3.8-flash', effort: 'low', sheets: out.sheets };
};

describe('long-page eval cases and drawing script', () => {
  it('validates both sheets (math 24 with (1)(2)(3), english 18) against the calculator', { meta: { guards: ['R407.5'] } }, () => {
    expect(loaded.sheets.map((s) => [s.id, s.subject, s.cases.length])).toEqual([
      ['math-24', 'math', 24],
      ['english-18', 'english', 18],
    ]);
    expect(validateLongPageCases(loaded)).toEqual([]);
    for (const c of loaded.cases.filter((item) => item.check.kind !== 'none')) {
      expect(String(truthOf(c.check)), c.label).toBe(c.answer);
    }
    const dir = makePagesWith(SCRIPT_FILE, 'long-page-truth-', '--truth-only');
    const truth: unknown = JSON.parse(readFileSync(join(dir, 'truth.json'), 'utf8'));
    expect(truth).toEqual(loaded.sheets.map((s) => ({
      id: s.id, subject: s.subject,
      questions: s.cases.map(({ label, sentence, options, answer, check }) => ({ label, sentence, options, answer, check })),
    })));
  });
});

const METRICS = { latencyMs: 100, usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 }, finishReason: 'stop' };
const makeLesson = (sheet: typeof loaded.sheets[number], fullWidth = false) => ({
  id: 'ok', subject: sheet.subject, points: [],
  questions: sheet.cases.map((c, i) => ({
    n: i + 1, label: c.label,
    sentence: fullWidth ? c.sentence.replace('+', '＋').replace('-', '－') : c.sentence,
    options: c.options, meaning: 'm', prompt: 'p?', keywords: [], parts: [], answer: c.answer, check: c.check,
  })),
});

const checkMathFailures = (sheet: typeof loaded.sheets[number], goodLesson: ReturnType<typeof makeLesson>) => {
  const cut = checkLongPageSheet(sheet, { ...goodLesson, skipped: ['22(3)'] }, METRICS, ['length']);
  expect(cut.checks['not-cut-off'].ok).toBe(false);
  expect(cut.checks['no-skipped'].ok).toBe(false);
  const swapped = [...goodLesson.questions];
  [swapped[0], swapped[1]] = [swapped[1]!, swapped[0]!];
  expect(checkLongPageSheet(sheet, { ...goodLesson, questions: swapped }, METRICS, ['stop']).checks.order.ok).toBe(false);
  const extra = [...goodLesson.questions, { ...goodLesson.questions[0]!, n: 25, label: '99' }];
  expect(checkLongPageSheet(sheet, { ...goodLesson, questions: extra }, METRICS, ['stop']).checks['no-invented'].ok).toBe(false);
  const wrongCalc = goodLesson.questions.map((q, i) => i === 0 ? { ...q, answer: '999' } : q);
  expect(checkLongPageSheet(sheet, { ...goodLesson, questions: wrongCalc }, METRICS, ['stop']).checks.calculator.ok).toBe(false);
  expect(checkLongPageSheet(sheet, { ...goodLesson, subject: 'english' }, METRICS, ['stop']).checks.subject.ok).toBe(false);
  const badText = goodLesson.questions.map((q, i) => i === 0 ? { ...q, sentence: 'different' } : q);
  expect(checkLongPageSheet(sheet, { ...goodLesson, questions: badText }, METRICS, ['stop']).checks.sentences.ok).toBe(false);
};

const checkEnglishOptions = () => {
  const eng = loaded.sheets[1]!;
  const good = makeLesson(eng);
  const engBadOpt = { ...good, id: 'e', questions: good.questions.map((q, i) => i === 0 ? { ...q, options: ['A. wrong', 'B. an', 'C. the'] } : q) };
  expect(checkLongPageSheet(eng, engBadOpt, METRICS, ['stop']).checks.options.ok).toBe(false);
};

const checkReplayRejections = async (rec: LongPageRecording) => {
  const stalePrompt: LongPageRecording = { ...rec, sheets: rec.sheets.map((s, i) => i === 0 ? { ...s, photoPromptDigest: 'stale' } : s) };
  await expect(replayRecording(loaded, stalePrompt)).rejects.toThrow(/out of date.*photo prompt/);
  const staleCases: LongPageRecording = { ...rec, sheets: rec.sheets.map((s, i) => i === 0 ? { ...s, casesDigest: 'stale' } : s) };
  await expect(replayRecording(loaded, staleCases)).rejects.toThrow(/out of date.*cases/);
  const missing: LongPageRecording = { ...rec, sheets: rec.sheets.slice(0, 1) };
  await expect(replayRecording(loaded, missing)).rejects.toThrow(/Missing recorded sheet/);
  const cut = await replayRecording(loaded, await recordAll('length'));
  expect(cut.problems.some((p) => p.includes('not-cut-off'))).toBe(true);
};

const checkSpendRefusal = async () => {
  const est = estimateLongPageCny(loaded, 'qwen3.8-flash', 7.1, new Date());
  expect(est.cny).toBeGreaterThan(0);
  expect(liveRefusal({ env: {}, envFileText: '', estimateCny: est.cny, budgetCny: 1 })).toMatch(/ALLOW_SPEND=1/);
  const underlying: BrainProvider = { id: 'qwen', model: 'qwen3.8-flash', complete: async () => ({ text: '{}', latencyMs: 1, usage: undefined as never }) };
  const tight = longPageSpend(underlying, 0.0000001, 7.1, () => new Date());
  await expect(tight.provider.complete({ prompt: 'a'.repeat(5000), effort: 'low', answerTokens: 16384 })).rejects.toThrow(/stopped at the budget/);
};

const checkCliMessages = () => {
  const cli = fileURLToPath(new URL('../run.ts', import.meta.url));
  const estRun = spawnSync(process.execPath, ['--import', 'tsx', cli, 'long-page', '--mode', 'estimate'], {
    encoding: 'utf8', env: { PATH: process.env.PATH },
  });
  expect(estRun.status, estRun.stderr).toBe(0);
  expect(estRun.stdout).toContain('long-page estimate: 42 questions, 2 pages');
  const missingReplay = spawnSync(process.execPath, ['--import', 'tsx', cli, 'long-page', '--mode', 'replay', '--from', '/nonexistent/replies.json'], {
    encoding: 'utf8', env: { PATH: process.env.PATH },
  });
  expect(missingReplay.status).toBe(1);
  expect(missingReplay.stderr).toContain('ALLOW_SPEND=1 npm run eval -- long-page --mode live --budget 1');
};

describe('long-page eval checks, replay binding, and spend', () => {
  it('normalizes whitespace and full-width forms and catches every failing check', { meta: { guards: ['R407.6'] } }, () => {
    expect(normalizeText('７ ＋ ６ ＝ □')).toBe(normalizeText('7+6=□'));
    const sheet = loaded.sheets[0]!;
    const goodLesson = makeLesson(sheet, true);
    expect(Object.values(checkLongPageSheet(sheet, goodLesson, METRICS, ['stop']).checks).every((c) => c.ok)).toBe(true);
    checkMathFailures(sheet, goodLesson);
    checkEnglishOptions();
  });

  it('replays a clean recording and rejects stale prompt digest, stale cases digest, cut-off reply, or missing sheet', { meta: { guards: ['R407.7'] } }, async () => {
    const rec = await recordAll();
    const ok = await replayRecording(loaded, rec);
    expect(ok.problems).toEqual([]);
    const md = formatLongPageReport(ok.pages, { mode: 'replay', spentCny: 0, problems: ok.problems });
    expect(md).toContain('| math-24 |');
    expect(md).toContain('| english-18 |');
    expect(md).toContain('not-cut-off');
    await checkReplayRejections(rec);
  });

  it('refuses live spend without ALLOW_SPEND=1, stops at budget, and runs estimate / missing-replay CLI messages', { timeout: 30_000, meta: { guards: ['R407.8'] } }, async () => {
    await checkSpendRefusal();
    checkCliMessages();
  });
});
