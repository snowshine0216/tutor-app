// Targeted fault injection complements Stryker's calculator, parser and gate coverage.
// Run only in disposable source copies. A compiler crash or a missing test is never a kill (src/mutants/judge.ts).
// A fifth value names the guard key that must kill the mutation; another failing test of the file then does not count.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { judgeCarrier, judgeControl, judgeMutant, mutate } from './src/mutants/judge.ts';
import { pooled } from './src/mutants/pool.ts';
import { testRows } from './src/runfiles.ts';

const cases = [
  ['shared/src/reading-check', 'reading-context', '!hasClearContextAnswer(text, accepted)', 'false'],
  ['backend/src/brain/worksheet-summary', 'worksheet-summary', 'const detail = points(note)', 'const detail = []'],
  ['shared/src/reading-context', 'reading-context', 'fragments.some(fragment => !framing.test(fragment))', 'false'],
  ['backend/src/brain/reading-parse', 'reading-inventory', 'visibleLabels && disagrees(visibleLabels, labels)', 'false', 'R146.1'],
  ['web/src/reading/auto-conversation', 'auto-conversation', 'now.enabled && now.idle', 'now.idle'],
  ['web/src/reading/auto-conversation', 'auto-conversation', 'now.question === question', 'true'],
  ['web/src/reading/auto-conversation', 'auto-conversation', 'now.start();', 'return;'],
  ['web/src/reading/auto-conversation', 'listen-gate', 'gate.generation() !== generation', 'false'], // T107 review N5: skip the generation check
  ['web/src/reading/auto-conversation', 'listen-gate-model', 'gate.generation() !== generation', 'false'],
  ['web/src/reading/listen-gate', 'listen-gate', 'state.generation += 1', 'state.generation += 0'], // cancel no longer voids a running playback
  ['web/src/reading/listen-gate', 'listen-gate-hook', ' || prev.said !== next.said', ''], // M5: a child turn no longer cancels
  ['web/src/reading/listen-gate', 'gate-step', "...(cancel ? ['cancel' as const] : []),", ''], // M5: invalidation skipped before release
  ['web/src/reading/listen-gate', 'gate-step', "...(drop ? ['drop' as const] : []),", ''],
  ['web/src/reading/auto-conversation', 'nav-intent', 'claimed ?? (interrupted ? undefined : ordinary)', 'interrupted ? undefined : ordinary'],
  ['web/src/reading/auto-conversation', 'navigation-model', 'claimed ?? (interrupted ? undefined : ordinary)', 'interrupted ? undefined : ordinary'],
  ['web/src/reading/auto-conversation', 'nav-intent', 'i.lesson === at.lesson', 'true'],
  ['web/src/reading/auto-conversation', 'nav-intent', 'i.question === at.question', 'true'],
  ['web/src/reading/nav-intent-core', 'nav-intent', "e.via === 'next' && ", ''], // T107 review #1: arming on any forward move
  ['web/src/reading/nav-intent-core', 'navigation-model', "e.via === 'next' && e.auto && e.to !== c.at.question", 'e.auto'], // unconditional arming on any go()
  ['web/src/reading/nav-intent-core', 'nav-intent', 'e.to !== c.at.question', 'true'],
  ['web/src/reading/nav-intent-core', 'nav-intent', 'c.ownStop ? { ...next, ownStop: false } : dropped(next)', '{ ...next, ownStop: false }'],
  ['shared/src/reading-context', 'reading-context', 'items.length === required.length && required.every', 'required.some'],
  ['shared/src/reading-context', 'reading-context', "key, 'I have ' + count[2] + ' ' + key", 'key'],
  ['backend/src/brain/worksheet-summary', 'worksheet-summary', "parts.join(', ')", "parts[0] ?? ''"],
  ['backend/src/brain/worksheet-summary', 'worksheet-summary', '&& !leaks(part)', '&& true'],
  ['backend/src/memory/reading-decision', 'reading-model', "event.right ? 'help' : 'wrong'", "'wrong'"],
  ['backend/src/memory/reading-decision', 'reading-model', "manual ? 'review' : classification ?? outcome", 'classification ?? outcome'], // T107 review N1
  ['backend/src/memory/reading-decision', 'reading-provenance', 'classification: prior.err', 'classification: undefined'],
  ['backend/src/memory/reading-decision', 'reading-manual', '|| !!prior?.manual', ''],
  ['backend/src/memory/reading-decision', 'reading-manual', '|| !!session?.manual', ''],
  ['web/src/reading/receipts', 'receipts', "last === 'resolved'", 'false'],
  ['web/src/reading/receipts', 'receipts', "return '已手动加入学习情况'", "return '已自动加入学习情况'"], // reading.receipt.source: always 自动
  ['web/src/reading/receipts', 'receipts', 'res.id === id && ', ''],
  // T141: the named witness must fail under the restored behaviour.
  ['backend/src/brain/reading-fields', 'photo-resilience', 'return String(option);', 'return option;', 'R354.1'],
  ['backend/src/brain/reading-parse', 'reading-resilience', 'return parsed.success ? [{ label: labels[index], q: parsed.data }] : [];', 'return [{ label: labels[index], q: question.parse(repairTeaching(fieldsOf(values[index]), repair)) }];', 'R354.2'],
  ['backend/src/brain/parse', 'photo-resilience', 'const item = gradeItem.safeParse(raw).data;', 'const item = gradeItem.parse(raw);', 'R354.3'],
  ['web/src/api', 'photo-resilience', 'timedSignal(PHOTO_CLIENT_MS, outer)', 'timedSignal(45_000, outer)', 'R354.4'],
  ['backend/src/brain/photo-call', 'photo-resilience', '}, PHOTO_SERVER_MS);', '}, 480_000);', 'R354.5'],
  ['web/src/photo-feedback', 'photo-error-table', "default: return '识别遇到了一点问题，请稍后再试。';", "default: return '识别服务暂时无法处理这张照片，请稍后再试。';", 'R354.6'],
  ['backend/src/brain/call', 'photo-call', '...(rejection ? { ok: false, error: rejection } : {})', '...(rejection ? {} : {})', 'R354.9'],
  // T143: notes-only worksheet page invariants.
  ['backend/src/brain/reading-parse', 'notes-page', 'if (!readable.length && !isHonestNotesOnly(parsedPoints.length, questions, visibleLabels))', 'if (!readable.length)', 'R358.1'],
  ['backend/src/brain/reading-parse', 'notes-page', 'questions.length === 0 && (!visibleLabels || visibleLabels.length === 0)', 'true', 'R358.2'],
  ['backend/src/brain/reading-fields', 'notes-page', 'const POINT_TEXT_MAX = 1500;', 'const POINT_TEXT_MAX = 400;', 'R358.3'],
  ['backend/src/brain/grade', 'notes-page', 'if (value.items.length || value.notesOnly) return { value };', 'if (value.items.length) return { value };', 'R358.6'],
  ['backend/src/voice/tools/sheet', 'notes-page', 'const isNotesOnlySheet = (s: Sheet) => s.items.length === 0 && Boolean(s.points?.length);', 'const isNotesOnlySheet = (_s: Sheet) => false;', 'R358.7'],
  ['web/src/reading/steps', 'steps', "l.subject === 'math' && l.questions.length > 0", "l.subject === 'math'", 'R358.15'],
  ['backend/src/brain/reading-fields', 'notes-page', '{ ...reply, [list]: [] }', 'value', 'R358.10'],
  ['backend/src/brain/reading-fields', 'notes-page', 'list in reply || !repairPoints(reply.points, () => {}).length', 'list in reply', 'R358.11'],
  ['backend/src/brain/reading-retry', 'notes-page-cut', "if (first.shown) throw new Error('The retry lost the questions');", '', 'R358.18'],
  ['backend/src/brain/reading-retry', 'notes-page-cut', 'first.named.length ? first.named : first.unread', '[]', 'R358.23'],
  ['backend/src/brain/reading-retry', 'notes-page-cut', 'return withNamed(page, first.named);', 'return page;', 'R358.27'],
  ['backend/src/brain/reading-parse', 'notes-page-cut', '.transform(bareLabel)', '.transform(String)', 'R358.31'],
  ['backend/src/brain/reading-parse', 'reading-resilience', "q.kind === 'choose' && !q.options.length ? UNMARKED : ", '', 'R359.5'],
  ['backend/src/brain/reading-retry', 'notes-page-cut', 'named: namedLabels(value)', 'named: []', 'R358.30'],
  ['backend/src/brain/grade', 'notes-page-cut', '!(notesOnly && reply.skipped?.length)', 'true', 'R358.24'],
  ['backend/src/voice/tools/sheet', 'notes-page-cut', 'skipped.length ? CUT_NEXT : NO_QUESTIONS_NEXT', 'NO_QUESTIONS_NEXT', 'R358.19'],
  ['backend/src/voice/tools/runner', 'notes-page-cut', '...(s.skipped.length ? { skipped: s.skipped } : {}),', '', 'R358.20'],
  ['backend/src/brain/providers/call-attempts', 'call-attempts-abort', 'if (entry.outcome === null) entry.fallbackOutcome = outcome;', '', 'R357.9'],
  ['backend/src/brain/providers/call-attempts', 'call-attempts-abort', "attemptSignal?.addEventListener('abort', stopped, { once: true });", '', 'R357.8'],
  // R111: each layer against a late frame of a cancelled reply, by its own guarded test.
  ['backend/src/voice/relay-state', 'relay-state', 'state.awaitingStart', 'false', 'R111.2'],
  ['backend/src/voice/relay', 'relay-lifecycle', 'if (lifecycle.awaitingStart) {', 'if (false) {', 'R111.3'],
];

const PARALLEL = 4;
const root = process.cwd();
const vitest = join(root, 'node_modules/vitest/vitest.mjs');
const running = new Set();
let interrupted;
['SIGINT', 'SIGTERM', 'SIGHUP'].forEach(signal => process.on(signal, () => {
  interrupted = signal;
  running.forEach(child => child.kill());
}));

const start = (cwd, test) => new Promise(resolve => {
  const child = spawn(process.execPath, [vitest, 'run', test + '.test.ts', '--reporter=json', '--outputFile=result.json'],
    { cwd, stdio: ['ignore', 'ignore', 'pipe'], timeout: 60000 });
  let stderr = '';
  running.add(child);
  child.stderr.on('data', chunk => { stderr += chunk; });
  child.on('error', error => { stderr += error.message; });
  child.on('close', (status, signal) => {
    running.delete(child);
    resolve({ status, error: status === 0 || status === 1 ? undefined : `${signal ?? 'exit ' + status} ${stderr}` });
  });
});

// One vitest run in its own copy of the workspace sources, so no run can see another's mutation.
const runCopy = async (copy, mutation, mutated) => {
  if (interrupted) throw Error('Interrupted');
  const workspace = mutation.file.split('/')[0];
  const cwd = join(copy, workspace);
  ['src', 'package.json'].forEach(part => cpSync(join(root, workspace, part), join(cwd, part), { recursive: true }));
  if (mutated !== undefined) writeFileSync(join(copy, mutation.file + '.ts'), mutated);
  const ended = await start(cwd, mutation.test);
  const report = join(cwd, 'result.json');
  const json = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')) : {};
  const detail = (json.testResults ?? []).map(file => file.message).filter(Boolean).join(' ');
  rmSync(copy, { recursive: true, force: true });
  return { ...ended, detail, rows: testRows(json, cwd) };
};

const suiteOf = mutation => mutation.file.split('/')[0] + ' ' + mutation.test;

const main = async dir => {
  const mutations = cases.map(([file, test, from, to, key]) => ({ file, test, from, to, key }));
  const planned = mutations.map(m => ({ ...m, mutated: mutate(m, readFileSync(join(root, m.file + '.ts'), 'utf8')) }));
  const suites = [...new Map(planned.map(m => [suiteOf(m), m])).values()];
  const controls = new Map(await pooled(suites, PARALLEL, async (m, i) => {
    const run = await runCopy(join(dir, 'control-' + i), m);
    judgeControl(m, run);
    return [suiteOf(m), run];
  }, () => {}));
  planned.forEach(m => judgeCarrier(m, controls.get(suiteOf(m))));
  await pooled(planned, PARALLEL, async (m, i) => {
    const killer = judgeMutant(m, controls.get(suiteOf(m)), await runCopy(join(dir, 'mutant-' + i), m, m.mutated));
    return ['Killed', m.file, m.from, 'by', killer, ...(m.key ? [`[${m.key}]`] : [])];
  }, line => console.log(...line));
};

const dir = mkdtempSync(join(root, 'reading-mutants-'));
try {
  await main(dir);
} catch (error) {
  if (!interrupted) throw error;
  console.error('Interrupted by ' + interrupted);
  process.exitCode = 130;
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
