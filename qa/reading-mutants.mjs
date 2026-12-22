// Targeted fault injection complements Stryker's calculator, parser and gate coverage.
// Run only in disposable source copies. A compiler crash or a missing test is never a kill.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const cases = [
  ['shared/src/reading-check', 'reading-context', '!hasClearContextAnswer(text, accepted)', 'false'],
  ['backend/src/brain/worksheet-summary', 'worksheet-summary', 'const detail = points(note)', 'const detail = []'],
  ['shared/src/reading-context', 'reading-context', 'fragments.some(fragment => !framing.test(fragment))', 'false'],
  ['backend/src/brain/reading', 'reading-inventory', 'visibleLabels && (', 'false && ('],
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
];

const root = process.cwd();
function failedTests(dir, test) {
  const run = spawnSync(process.execPath, [join(root, 'node_modules/vitest/vitest.mjs'), 'run', test + '.test.ts', '--reporter=json', '--outputFile=result.json'],
    { cwd: dir, encoding: 'utf8', timeout: 60000 });
  if (run.error || ![0, 1].includes(run.status)) throw run.error ?? Error(run.stderr);
  const report = JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8'));
  rmSync(join(dir, 'result.json'));
  const tests = report.testResults.flatMap(file => file.assertionResults);
  if (!tests.length || tests.some(t => !['passed', 'failed'].includes(t.status))) throw Error('Incomplete suite ' + test);
  return tests.filter(t => t.status === 'failed').map(t => t.fullName);
}

const dir = mkdtempSync(join(root, 'reading-mutants-'));
try {
  const checked = new Set();
  for (const [file, test, from, to] of cases) {
    const workspace = file.split('/')[0];
    const target = join(dir, workspace);
    if (!checked.has(workspace)) {
      cpSync(join(root, workspace, 'src'), join(target, 'src'), { recursive: true });
      checked.add(workspace);
    }
    const path = join(dir, file + '.ts');
    const original = readFileSync(path, 'utf8');
    if (original.split(from).length !== 2) throw Error('Update stale mutation in ' + file + ' for ' + from);
    if (failedTests(target, test).length) throw Error('Baseline failed for ' + test);
    writeFileSync(path, original.replace(from, to));
    const killed = failedTests(target, test);
    if (!killed.length) throw Error('Survived in ' + file + ' removing ' + from);
    console.log('Killed', file, from, 'by', killed[0]);
    writeFileSync(path, original);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
