// I/O edge of the judge (T53b):
//   npm run eval:labels [-- --from <practice replies.json>]   → qa/evals/practice/labels.yaml for the parent (H2)
//   npm run eval:judge [-- --mode replay|live --from <judge replies.json> --budget ¥]
// The judge is the other model family than the one that wrote the items. Live needs ALLOW_SPEND=1 and an estimate
// within --budget (default ¥1). Results go to qa/runs/ (git-ignored).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { loadConfig } from '../../../backend/src/config';
import { pickBrain } from '../../../backend/src/brain/defaults';
import { BRAIN_MODELS } from '../../../backend/src/brain/registry';
import { DEFAULT_SETTINGS } from '../../../backend/src/settings/schema';
import { runDirName } from '../report';
import { estimateCny, liveRefusal } from './budget';
import { agreement, judgeFamily } from './judge';
import { judgeReplayNotes, replayJudge, runJudge, type JudgeRecorded } from './judge-jobs';
import { parseJudgeArgs } from './judge-args';
import { judgeMarkdown } from './judge-report';
import { labelItems, readLabels, readSheet, renderSheet } from './labels';
import { fromCaller, LABELS, LIVE_PRACTICE } from './paths';
import { reserveRunDir } from './run-directory';
import type { PracticeRecorded } from './practice-jobs';

const git = (...a: string[]) => spawnSync('git', a, { encoding: 'utf8' }).stdout.trim();
const root = git('rev-parse', '--show-toplevel');
const ENV_FILE = join(root, '.env');
const envFileText = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '';
const FX = DEFAULT_SETTINGS.fxRate;
const stop = (msg: string): never => { console.error(msg); process.exit(1); };

const v = (() => { try { return parseJudgeArgs(process.argv.slice(2)); } catch (e) { return stop((e as Error).message); } })();
const cmd = v.cmd;

const writeLabels = () => {
  const from = v.from ? fromCaller(v.from) : LIVE_PRACTICE;
  if (existsSync(LABELS) && readLabels(readFileSync(LABELS, 'utf8')).some((l) => l.answer !== null)) {
    stop(`${LABELS} already holds the parent's answers; move it away first.`);
  }
  const recorded = JSON.parse(readFileSync(from, 'utf8')) as PracticeRecorded[];
  const items = labelItems(recorded);
  writeFileSync(LABELS, renderSheet(items, { generator: recorded[0]?.provider ?? 'deepseek', from: from.slice(root.length + 1) }));
  console.log(`wrote ${items.length} items (${items.filter((x) => x.kind === 'practice').length} practice sets, ${items.filter((x) => x.kind === 'explain').length} explanations) to ${LABELS}`);
};

const judge = async () => {
  const sheetPath = v.labels ? fromCaller(v.labels) : LABELS;
  const text = readFileSync(sheetPath, 'utf8');
  const sheet = readSheet(text);
  const { mode, budgetCny } = v;
  const judgeId = judgeFamily(sheet.generator);
  const out = await (async () => {
    if (mode === 'replay') {
      if (!v.from) return stop('Replay needs --from qa/runs/<judge run>/replies.json (a live judge run writes it).');
      const recorded = JSON.parse(readFileSync(fromCaller(v.from), 'utf8')) as JudgeRecorded[];
      return { verdicts: replayJudge(sheet.items, recorded), recorded: undefined, spentCny: 0, notes: judgeReplayNotes(sheet.items, recorded), judge: recorded[0]?.model ?? judgeId };
    }
    const model = BRAIN_MODELS.find((m) => m.id === judgeId)?.model ?? judgeId;
    const estimate = estimateCny([{ model, calls: sheet.items.length }], { fx: FX, at: new Date() });
    console.log(`live: ${sheet.items.length} items judged by ${model}, estimated ¥${estimate.toFixed(2)} (budget ¥${budgetCny})`);
    const refusal = liveRefusal({ env: process.env, envFileText, estimateCny: estimate, budgetCny });
    if (refusal) stop(refusal);
    const pick = pickBrain(loadConfig({ ...parseEnv(envFileText), ...process.env }), { provider: judgeId, effort: 'low' });
    if ('missing' in pick) return stop(`${judgeId} needs ${pick.missing} in .env`);
    const r = await runJudge(sheet.items, () => pick.provider, { effort: 'low', now: () => new Date(), fx: FX, budgetCny });
    return { verdicts: r.verdicts, recorded: r.recorded, spentCny: r.spentCny, notes: [...r.errors.map((e) => `error: ${e}`), ...(r.stopped ? [r.stopped] : [])], judge: model };
  })();
  const measured = agreement(readLabels(text), out.verdicts);
  const ag = mode === 'replay' && out.notes.length
    ? { ...measured, usable: false, blockers: [...measured.blockers, 'historical judge prompts differ from the current rubric; replay is report-only'] }
    : measured;
  const sha = git('rev-parse', 'HEAD');
  const at = new Date().toISOString();
  const runs = join(root, 'qa', 'runs');
  const dir = reserveRunDir(runs, `${runDirName(at, sha)}-eval-judge-${mode}`);
  writeFileSync(join(dir, 'judge.json'), `${JSON.stringify({ mode, sha, at, judge: out.judge, spentCny: out.spentCny, verdicts: out.verdicts, agreement: ag, notes: out.notes }, null, 2)}\n`);
  if (out.recorded) writeFileSync(join(dir, 'replies.json'), `${JSON.stringify(out.recorded, null, 2)}\n`);
  const md = judgeMarkdown({ mode, sha: sha.slice(0, 7), at, judge: out.judge, spentCny: out.spentCny, verdicts: out.verdicts, agreement: ag, notes: out.notes });
  writeFileSync(join(dir, 'report.md'), md);
  console.log(`${md}\nresults: ${dir}`);
};

await (cmd === 'labels' ? Promise.resolve(writeLabels()) : cmd === 'judge' ? judge() : Promise.resolve(stop('usage: npm run eval:labels | npm run eval:judge [-- --mode replay|live --from replies.json --budget ¥]'))).catch((e: Error) => stop(e.message));
