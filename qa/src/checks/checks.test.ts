import { describe, expect, it } from 'vitest';
import { envCheck } from './env';
import { webSecretsCheck } from './secrets';
import { testDataDirCheck } from './datadir';
import { focusCheck } from './focus';
import { CHECKS, runChecks, formatFinding } from './index';
import type { Check, SourceFile } from './types';

const f = (path: string, ...lines: string[]): SourceFile => ({ path, text: lines.join('\n') });
const ids = (check: Check, files: SourceFile[]) => check.run(files).map((x) => `${x.path}:${x.line}`);

describe('C1 envCheck: key variables are read only in backend/src/config.ts', () => {
  it('flags a key read from process.env outside config.ts', () => {
    expect(ids(envCheck, [f('backend/src/brain/x.ts', 'const a = 1;', 'const k = process.env.DEEPSEEK_API_KEY;')])).toEqual(['backend/src/brain/x.ts:2']);
  });
  it('flags bracket access to a secret-like variable', () => {
    expect(ids(envCheck, [f('backend/scripts/s.ts', "const t = process.env['DOUBAO_TOKEN'];")])).toEqual(['backend/scripts/s.ts:1']);
  });
  it('allows config.ts, non-secret variables, and tests passing fake env objects', () => {
    expect(ids(envCheck, [
      f('backend/src/config.ts', 'const k = process.env.DEEPSEEK_API_KEY;'),
      f('backend/scripts/live.ts', "if (process.env.LIVE !== '1') {}"),
      f('backend/src/x.test.ts', "loadConfig({ DEEPSEEK_API_KEY: 'k' })"),
    ])).toEqual([]);
  });
  it('review #9: flags destructuring and optional access', () => {
    expect(ids(envCheck, [f('backend/scripts/s.ts', 'const { DEEPSEEK_API_KEY, PORT } = process.env;', 'const t = process.env?.DOUBAO_TOKEN;')])).toEqual(['backend/scripts/s.ts:1', 'backend/scripts/s.ts:2']);
  });
  it('names the fix in its message', () => {
    expect(envCheck.run([f('backend/src/a.ts', 'process.env.QWEN_API_KEY')])[0].message).toContain('loadConfig');
  });
});

describe('C2 webSecretsCheck: no keys or direct provider calls in the browser, no key-like literals anywhere', () => {
  it('flags env access and key names in web/src', () => {
    expect(ids(webSecretsCheck, [f('web/src/api.ts', 'const a = process.env.X;', 'const n = "DEEPSEEK_API_KEY";')])).toEqual(['web/src/api.ts:1', 'web/src/api.ts:2']);
  });
  it('flags a provider endpoint called from web/src', () => {
    expect(ids(webSecretsCheck, [f('web/src/x.ts', "fetch('https://api.deepseek.com/v1/chat')")])).toEqual(['web/src/x.ts:1']);
  });
  it('flags a key-like literal in any file', () => {
    const fake = ['sk', 'abcdefghijklmnopqrstuvwxyz123456'].join('-');
    expect(ids(webSecretsCheck, [f('backend/src/a.ts', `const k = '${fake}';`)])).toEqual(['backend/src/a.ts:1']);
  });
  it('allows backend code that names key variables', () => {
    expect(ids(webSecretsCheck, [f('backend/src/config.ts', "deepseek: 'DEEPSEEK_API_KEY',")])).toEqual([]);
  });
});

describe('C3 testDataDirCheck: tests never touch backend/data', () => {
  it('flags a server test built from loadConfig (the pre-D17 grade.test.ts)', () => {
    const preFix = f('backend/src/routes/grade.test.ts',
      "import { buildServer } from '../server';",
      "import { loadConfig } from '../config';",
      "const app = buildServer({ config: loadConfig({}), db });");
    expect(ids(testDataDirCheck, [preFix])).toEqual(['backend/src/routes/grade.test.ts:3']);
  });
  it('flags a test that opens, reads or writes a backend/data path', () => {
    expect(ids(testDataDirCheck, [f('backend/src/a.test.ts',
      "openDb('backend/data/tutor.sqlite')",
      "readFileSync(join(root, 'backend/data/trace/x.jpg'))",
      "const cfg = loadConfig({ TUTOR_DATA_DIR: 'backend/data' });")])).toEqual(['backend/src/a.test.ts:1', 'backend/src/a.test.ts:2', 'backend/src/a.test.ts:3']);
  });
  it('review #9: flags the default dataDir taken from loadConfig in a test', () => {
    expect(ids(testDataDirCheck, [f('backend/src/a.test.ts', 'const db = openDb(loadConfig({}).dataDir);')])).toEqual(['backend/src/a.test.ts:1']);
  });
  it('allows naming backend/data as data, e.g. in tests of the guards that protect it', () => {
    expect(ids(testDataDirCheck, [f('qa/src/guard.test.ts', "const LIVE = '/Users/me/tutor-app/backend/data';", "['rm backend/data/tutor.sqlite', 'G1'],")])).toEqual([]);
  });
  it('allows testConfig() servers and loadConfig without a server', () => {
    expect(ids(testDataDirCheck, [
      f('backend/src/routes/g.test.ts', 'const app = buildServer({ config: testConfig(), db });'),
      f('backend/src/brain/registry.test.ts', "makeProvider('qwen', loadConfig({}))"),
      f('backend/src/notatest.ts', "const p = 'backend/data';"),
    ])).toEqual([]);
  });
});

describe('C7 focusCheck: no focused or skipped tests', () => {
  it('flags .only, .skip, xit and xdescribe in test files', () => {
    const only = ['it', 'only'].join('.');
    const skip = ['describe', 'skip'].join('.');
    expect(ids(focusCheck, [f('web/src/a.test.tsx', `${only}('x', () => {});`, `${skip}('y', () => {});`, `${['x', 'it'].join('')}('z', () => {});`)]))
      .toEqual(['web/src/a.test.tsx:1', 'web/src/a.test.tsx:2', 'web/src/a.test.tsx:3']);
  });
  it('review #9: flags skip.each, skipIf, runIf, todo, chained modifiers and a skip inside the test', () => {
    const calls = [['it', 'skip', 'each([1])'], ['it', 'skipIf(ci)'], ['describe', 'runIf(mac)'], ['test', 'todo'], ['describe', 'concurrent', 'only'], ['ctx', 'skip()']];
    const src = calls.map((parts) => `${parts.join('.')}('x', () => {});`);
    expect(ids(focusCheck, [f('web/src/a.test.ts', ...src)])).toHaveLength(6);
  });
  it('P2 review #2: also scans Playwright journeys (.spec.ts) and flags fixme, fail and fails', () => {
    const calls = [['test', 'only'], ['test', 'fixme'], ['test', 'describe', 'fixme'], ['test', 'fail'], ['it', 'fails']];
    const src = calls.map((parts) => `${parts.join('.')}('x', async () => {});`);
    expect(ids(focusCheck, [f('qa/e2e/journeys/j1.spec.ts', ...src, "await test.step('1 open', async () => {});")])).toHaveLength(5);
  });
  it('ignores non-test files and ordinary words', () => {
    expect(ids(focusCheck, [f('web/src/a.ts', "const only = list.skip(2);"), f('web/src/b.test.ts', "it('skips only blanks', () => {});")])).toEqual([]);
  });
});

describe('runChecks', () => {
  it('honours an inline qa-allow marker that names the check and a reason', () => {
    const files = [f('backend/src/a.ts', '// qa-allow(C1): one-off migration script reads the old key name', 'process.env.OLD_API_KEY')];
    expect(runChecks([envCheck], files)).toEqual([]);
  });
  it('does not honour a marker without a reason or for another check', () => {
    expect(runChecks([envCheck], [f('backend/src/a.ts', '// qa-allow(C1)', 'process.env.OLD_API_KEY')])).toHaveLength(1);
    expect(runChecks([envCheck], [f('backend/src/a.ts', '// qa-allow(C2): x', 'process.env.OLD_API_KEY')])).toHaveLength(1);
  });
  it('review #14: the checks\' own tests are scanned by C7 (and C5), not by the checks whose violations they hold as fixtures', () => {
    const fixture = f('qa/src/checks/checks.test.ts', "openDb('backend/data/tutor.sqlite')", `${['it', 'only'].join('.')}('x', () => {});`);
    expect(runChecks(CHECKS, [fixture]).map((x) => x.check)).toEqual(['C7', 'C5']);
  });
  it('formats a finding as check, location and message', () => {
    expect(formatFinding({ check: 'C1', path: 'a.ts', line: 3, message: 'm' })).toBe('C1 a.ts:3  m');
  });
});
