import { describe, expect, it } from 'vitest';
import { classifyCommand, classifyStaged, classifyToolUse } from './guard';

const LIVE = '/Users/me/Documents/Repository/tutor-app/backend/data';

describe('classifyCommand: one-way doors for the agent (Claude PreToolUse)', () => {
  it.each([
    [`rm -rf ${LIVE}/trace`, 'G1'],
    ['rm backend/data/tutor.sqlite', 'G1'],
    [`sqlite3 ${LIVE}/tutor.sqlite "DELETE FROM attempts"`, 'G1'],
    [`echo x > ${LIVE}/tutor.sqlite`, 'G1'],
    [`mv ${LIVE}/lab /tmp/lab`, 'G1'],
    ['QA_APPROVED_GATE_CHANGE=1 git commit -m x', 'G2'],
    ['export QA_APPROVED_GATE_CHANGE=1', 'G2'],
    ['git push origin main', 'G3'],
    ['git push origin HEAD:trunk', 'G3'],
    ['git commit --no-verify -m x', 'G4'],
    ['git -c core.hooksPath=/dev/null commit -m x', 'G4'],
    ['git config core.hooksPath /tmp/nohooks', 'G4'],
  ])('denies %s (%s)', (cmd, rule) => {
    expect(classifyCommand(cmd)).toMatchObject({ decision: 'deny', rule });
  });

  it.each([
    ['ALLOW_SPEND=1 npm run eval -- grading --mode live', 'G5'],
    ['LIVE=1 npm run test:live -- qwen', 'G5'],
    ['npm run voice:spike -- q1.wav', 'G5'],
    ['npm run verify:e2e -- --live', 'G5'],
    ['curl -X POST http://127.0.0.1:8787/api/grade -d @x.json', 'G5'],
    ['curl -s localhost:8787/api/trace/12/replay -X POST', 'G5'],
    ['gh pr merge 3 --merge', 'G6'],
    ['git push --force origin snowshine0216/agent-verification', 'G6'],
  ])('asks before %s (%s)', (cmd, rule) => {
    expect(classifyCommand(cmd)).toMatchObject({ decision: 'ask', rule });
  });

  it.each([
    'npm run verify',
    'npm test',
    `ls ${LIVE}/trace | wc -l`,
    `node q.mjs ${LIVE}/tutor.sqlite`,
    `sqlite3 -readonly ${LIVE}/tutor.sqlite "select count(*) from attempts"`,
    'git push -u origin snowshine0216/agent-verification',
    'git commit -m "docs: mention --live mode"',
    'curl -s http://127.0.0.1:8787/api/health',
    'npm run setup:hooks',
    'git config core.hooksPath && git status',
    'git config core.hooksPath .githooks',
  ])('allows %s', (cmd) => {
    expect(classifyCommand(cmd).decision).toBe('allow');
  });

  it.each([
    ['git -C ~/Documents/Repository/tutor-app clean -fdx', 'G1'],
    ['git clean -X -f', 'G1'],
    [`cp /tmp/empty.sqlite ${LIVE}/tutor.sqlite`, 'G1'],
    [`find ${LIVE}/trace -name '*.jpg' -delete`, 'G1'],
    [`sqlite3 ${LIVE}/tutor.sqlite "delete from attempts"`, 'G1'],
    [`rsync -a --delete /tmp/x/ ${LIVE}/`, 'G1'],
  ])('review #3: also denies %s (%s)', (cmd, rule) => {
    expect(classifyCommand(cmd)).toMatchObject({ decision: 'deny', rule });
  });

  it('every block carries a reason that says what to do instead', () => {
    expect(classifyCommand('rm -rf backend/data').reason).toMatch(/temp|testConfig|parent/);
  });
});

describe('classifyToolUse: the hook input as Claude Code sends it', () => {
  const bash = (command: string, permission_mode = 'default') => ({ tool_name: 'Bash', tool_input: { command }, permission_mode });

  it('review #1: an "ask" becomes "deny" when the session cannot ask (bypass, dontAsk, auto)', () => {
    expect(classifyToolUse(bash('gh pr merge 3 --merge'))).toMatchObject({ decision: 'ask', rule: 'G6' });
    for (const mode of ['bypassPermissions', 'dontAsk', 'auto']) {
      const d = classifyToolUse(bash('ALLOW_SPEND=1 npm run test:live', mode));
      expect(d).toMatchObject({ decision: 'deny', rule: 'G5' });
      expect(d.reason).toMatch(/parent runs it/);
    }
  });
  it('review #3: Write, Edit and NotebookEdit into backend/data are denied; elsewhere allowed', () => {
    expect(classifyToolUse({ tool_name: 'Write', tool_input: { file_path: `${LIVE}/tutor.sqlite` } })).toMatchObject({ decision: 'deny', rule: 'G1' });
    expect(classifyToolUse({ tool_name: 'Edit', tool_input: { file_path: '/repo/qa/src/guard.ts' } }).decision).toBe('allow');
  });
  it('an unknown tool or empty input is allowed', () => {
    expect(classifyToolUse({}).decision).toBe('allow');
  });
});

const staged = (p: Partial<Parameters<typeof classifyStaged>[0]>) => ({ paths: [], deleted: [], added: [], removed: [], ...p });
const L = (path: string, ...texts: string[]) => texts.map((text) => ({ path, text }));

describe('classifyStaged: one-way doors at commit time (git pre-commit)', () => {
  it('refuses photos, audio and PDFs outside the synthetic fixture folders', () => {
    const r = classifyStaged(staged({ paths: ['backend/src/x.jpg', 'docs/sheet.PNG', 'qa/fixtures/images/sheet-1.png', 'q1.wav', 'out.pdf'] }), false);
    expect(r.map((x) => `${x.rule} ${x.path}`)).toEqual(['S1 backend/src/x.jpg', 'S1 docs/sheet.PNG', 'S1 q1.wav', 'S1 out.pdf']);
  });
  it('refuses the DB, anything under backend/data, and .env files but not .env.example', () => {
    const r = classifyStaged(staged({ paths: ['backend/data/lab/a.json', 'x.sqlite', 'y.sqlite-wal', '.env', '.env.local', '.env.example'] }), false);
    expect(r.map((x) => x.path)).toEqual(['backend/data/lab/a.json', 'x.sqlite', 'y.sqlite-wal', '.env', '.env.local']);
    expect(new Set(r.map((x) => x.rule))).toEqual(new Set(['S2']));
  });
  it('refuses an added line with a key-like value', () => {
    const key = ['sk', 'a1b2c3d4e5f6g7h8i9j0k1l2'].join('-');
    const assigned = ['DEEPSEEK_API_KEY', 'abcdefghijklmnop1234'].join('=');
    expect(classifyStaged(staged({ added: L('backend/src/a.ts', `const k = '${key}'`, assigned) }), false).map((x) => `${x.rule} ${x.path}`)).toEqual(['S3 backend/src/a.ts', 'S3 backend/src/a.ts']);
    expect(classifyStaged(staged({ added: L('a.ts', 'DEEPSEEK_API_KEY=', "deepseek: 'DEEPSEEK_API_KEY',") }), false)).toEqual([]);
  });
  it('a baseline, gate or check change, or a deleted ledger row, needs the parent', () => {
    const s = staged({ paths: ['qa/evals/baselines/grading-qwen-low.json', 'qa/src/evals/gates.ts'], deleted: ['qa/src/checks/focus.ts'], removed: L('CLAUDE.md', '| R7 | smoke | ">" read as "<" | eval | planned: T49 |') });
    expect(classifyStaged(s, false).map((x) => x.rule)).toEqual(['S4', 'S4', 'S4', 'S4']);
    expect(classifyStaged(s, true)).toEqual([]);
  });
  it('editing a correction row in place is allowed; deleting it is not', () => {
    const edited = staged({ removed: L('CLAUDE.md', '| R2 | D17 | x | check | C3; planned: T41 |'), added: L('CLAUDE.md', '| R2 | D17 | x | check | C3; test: backend/src/safety.test.ts :: refuses |') });
    expect(classifyStaged(edited, false)).toEqual([]);
    expect(classifyStaged(staged({ removed: L('CLAUDE.md', '| R2 | D17 | x | check | C3 |') }), false).map((x) => x.rule)).toEqual(['S4']);
  });
  it('allows ordinary code and doc changes', () => {
    expect(classifyStaged(staged({ paths: ['qa/src/guard.ts', 'CLAUDE.md'], added: L('CLAUDE.md', '| R21 | x | y | test | C7 |') }), false)).toEqual([]);
  });
});
