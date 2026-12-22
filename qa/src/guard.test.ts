import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALLOWED_COMMANDS, ALSO_DENIED, ASKED, DENIED, LIVE, SEGMENTS_ALLOWED, VARIANTS_ASKED, VARIANTS_DENIED } from './guard-cases';
import { classifyCommand, classifyStaged, classifyToolUse, generatorFor, manifestEntries } from './guard';

describe('classifyCommand: one-way doors for the agent (Claude PreToolUse)', () => {
  it.each(DENIED)('denies %s (%s)', (cmd, rule) => {
    expect(classifyCommand(cmd)).toMatchObject({ decision: 'deny', rule });
  });

  it.each(ASKED)('asks before %s (%s)', (cmd, rule) => {
    expect(classifyCommand(cmd)).toMatchObject({ decision: 'ask', rule });
  });

  it.each([...ALLOWED_COMMANDS,
    'git config core.hooksPath && git status',
    'git config core.hooksPath .githooks',
  ])('allows %s', { meta: { guards: ['R21.1'], cases: ['classifyCommand: one-way doors for the agent (Claude PreToolUse) allows npm run verify', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) allows npm test', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) allows ls /Users/me/Documents/Repository/tutor-app/backend/data/trace | wc -l', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) allows node q.mjs /Users/me/Documents/Repository/tutor-app/backend/data/tutor.sqlite', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) allows sqlite3 -readonly /Users/me/Documents/Repository/tutor-app/backend/data/tutor.sqlite "select count(*) from attempts"', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) allows git push -u origin snowshine0216/agent-verification', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) allows git commit -m "docs: mention --live mode"', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) allows curl -s http://127.0.0.1:8787/api/health', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) allows npm run setup:hooks', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) allows npm run merge:safe -- 5', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) allows gh api repos/snowshine0216/tutor-app/pulls/5/merge', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) allows git config core.hooksPath && git status', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) allows git config core.hooksPath .githooks'] } }, (cmd) => {
    expect(classifyCommand(cmd).decision).toBe('allow');
  });

  it.each(ALSO_DENIED)('review #3: also denies %s (%s)', (cmd, rule) => {
    expect(classifyCommand(cmd)).toMatchObject({ decision: 'deny', rule });
  });

  it.each(SEGMENTS_ALLOWED)('review #10: allows %s (each segment is read on its own; messages and file content are not commands)', { meta: { guards: ['R24.1'], cases: ['classifyCommand: one-way doors for the agent (Claude PreToolUse) review #10: allows git push -u origin snowshine0216/x && gh pr create --base main --title "QA harness" (each segment is read on its own; messages and file content are not commands)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #10: allows git commit -m "docs: never rm -rf backend/data; git clean -x wipes it" (each segment is read on its own; messages and file content are not commands)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #10: allows cat > notes.md <<\'EOF\'\nrm -rf backend/data\nEOF (each segment is read on its own; messages and file content are not commands)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #10: allows git commit -F - <<EOF\nQA_APPROVED_GATE_CHANGE=1 is for the parent\nEOF (each segment is read on its own; messages and file content are not commands)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #10: allows git commit -m "$(cat <<\'EOF\'\nfix: G1 mentions backend/data and git clean -x\nEOF\n)" (each segment is read on its own; messages and file content are not commands)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #10: allows cp /Users/me/Documents/Repository/tutor-app/backend/data/tutor.sqlite /tmp/backup.sqlite (each segment is read on its own; messages and file content are not commands)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #10: allows ls /Users/me/Documents/Repository/tutor-app/backend/data/trace | tee /tmp/list.txt (each segment is read on its own; messages and file content are not commands)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #10: allows grep -rn "rm" /Users/me/Documents/Repository/tutor-app/backend/data/notes.txt (each segment is read on its own; messages and file content are not commands)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #10: allows git commit -m "test: mention --live and ALLOW_SPEND in a message" (each segment is read on its own; messages and file content are not commands)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #10: allows for c in \'gh pr merge 3\' \'ALLOW_SPEND=1 npm run test:live\'; do echo "$c"; done (each segment is read on its own; messages and file content are not commands)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #10: allows python3 - <<\'PY\'\ns = s.replace(\'was: `cd …/backend && rm -rf data`\', \'fixed\')\nPY (each segment is read on its own; messages and file content are not commands)'] } }, (cmd) => {
    expect(classifyCommand(cmd)).toMatchObject({ decision: 'allow' });
  });

  it.each(VARIANTS_DENIED)('review #3 #7: denies the variant %s (%s)', { meta: { guards: ['R25.1'], cases: ['classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant cd ~/Documents/Repository/tutor-app/backend && rm -rf data (G1)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant (cd backend; rm -rf ./data/trace) (G1)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant node -e "require(\'fs\').rmSync(\'/Users/me/Documents/Repository/tutor-app/backend/data\', { recursive: true })" (G1)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant python3 - <<\'EOF\'\nimport shutil\nshutil.rmtree(\'/Users/me/Documents/Repository/tutor-app/backend/data\')\nEOF (G1)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant cat <<\'EOF\' | sh\nrm -rf /Users/me/Documents/Repository/tutor-app/backend/data\nEOF (G1)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant bash -c "cd backend && rm -rf data" (G1)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant echo "$(rm -rf /Users/me/Documents/Repository/tutor-app/backend/data)" (G1)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant find /Users/me/Documents/Repository/tutor-app/backend/data -name \'*.jpg\' | xargs rm (G1)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant git push origin "main" (G3)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant git push origin \'trunk\' (G3)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant git push origin HEAD:refs/heads/main (G3)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant git push origin +main (G3)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant git push origin --delete main (G3)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant git push --all origin (G3)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant git commit -nm x (G4)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant git config --unset core.hooksPath (G4)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant git config core.hookspath /tmp/x (G4)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant git -c core.hooksPath= commit -m x (G4)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit -m x (G4)', 'classifyCommand: one-way doors for the agent (Claude PreToolUse) review #3 #7: denies the variant git push --no-verify origin snowshine0216/x (G4)'] } }, (cmd, rule) => {
    expect(classifyCommand(cmd)).toMatchObject({ decision: 'deny', rule });
  });

  it.each(VARIANTS_ASKED)('review #7: asks before the quoted or refspec variant %s (%s)', (cmd, rule) => {
    expect(classifyCommand(cmd)).toMatchObject({ decision: 'ask', rule });
  });

  it('review #3: knows the working directory the hook reports', () => {
    expect(classifyCommand('rm -rf data/trace', '/Users/me/tutor-app/backend')).toMatchObject({ decision: 'deny', rule: 'G1' });
    expect(classifyCommand('rm -rf *', '/Users/me/tutor-app/backend/data/trace')).toMatchObject({ decision: 'deny', rule: 'G1' });
    expect(classifyCommand('rm -rf data/trace', '/Users/me/tutor-app/qa').decision).toBe('allow');
  });

  it('every block carries a reason that says what to do instead', () => {
    expect(classifyCommand('rm -rf backend/data').reason).toMatch(/temp|testConfig|parent/);
  });
});

describe('classifyToolUse: the hook input as Claude Code sends it', () => {
  const bash = (command: string, permission_mode = 'default') => ({ tool_name: 'Bash', tool_input: { command }, permission_mode });

  it('review #1: an "ask" becomes "deny" when the session cannot ask (bypass, dontAsk, auto)', { meta: { guards: ['R22.1'] } }, () => {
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
  it('passes the hook cwd to the command classifier', () => {
    expect(classifyToolUse({ tool_name: 'Bash', tool_input: { command: 'rm -rf data' }, cwd: '/repo/backend' })).toMatchObject({ decision: 'deny', rule: 'G1' });
  });
  it('G7: the agent never writes .env (keys, and ALLOW_SPEND must not hide there); .env.example is fine', () => {
    expect(classifyToolUse({ tool_name: 'Edit', tool_input: { file_path: '/repo/.env' } })).toMatchObject({ decision: 'deny', rule: 'G7' });
    expect(classifyToolUse({ tool_name: 'Write', tool_input: { file_path: '/repo/backend/.env.local' } })).toMatchObject({ decision: 'deny', rule: 'G7' });
    expect(classifyToolUse({ tool_name: 'Write', tool_input: { file_path: '/repo/.env.example' } }).decision).toBe('allow');
  });
  it('T107 review #10: equivalent spellings of a protected path get the same decision as the plain one', { meta: { guards: ['R188.1'] } }, () => {
    const decide = (p: string, cwd = '/repo') => classifyToolUse({ tool_name: 'Edit', tool_input: { file_path: p }, cwd });
    for (const p of ['backend/data/x', 'backend/./data/x', 'backend/../backend/data/x', 'backend//data/x', '/repo/backend/./data/x', '//repo//backend/data/x'])
      expect(decide(p), p).toMatchObject({ decision: 'deny', rule: 'G1' });
    expect(decide('data/x', '/repo/backend')).toMatchObject({ decision: 'deny', rule: 'G1' });
    for (const p of ['.env', './.env', 'web/../.env', './/.env', '/repo/web/../.env', 'backend/./.env.local', '.ENV', '../repo/.env'])
      expect(decide(p), p).toMatchObject({ decision: 'deny', rule: 'G7' });
  });
  it('T107 review #10: a path that escapes the repo root keeps its protected decision, ordinary outside paths stay allowed', { meta: { guards: ['R188.2'] } }, () => {
    const decide = (p: string) => classifyToolUse({ tool_name: 'Write', tool_input: { file_path: p }, cwd: import.meta.dirname });
    expect(decide('../../../../backend/data/x')).toMatchObject({ decision: 'deny', rule: 'G1' });
    expect(decide('../../elsewhere/.env')).toMatchObject({ decision: 'deny', rule: 'G7' });
    expect(decide('../../elsewhere/notes.md').decision).toBe('allow');
    expect(decide('../.env.example').decision).toBe('allow');
  });
  it('T107 review #10: a symlink to a protected file is classified by its target, existing or dangling', { meta: { guards: ['R188.3'] } }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'guard-link-'));
    const live = join(dir, 'backend', 'data'); // a fake tree under a temp dir, never the real data dir
    mkdirSync(live, { recursive: true });
    writeFileSync(join(dir, '.env'), 'K=1');
    symlinkSync(join(dir, '.env'), join(dir, 'a.txt'));
    symlinkSync(live, join(dir, 'd'));
    symlinkSync(join(dir, 'missing/.env'), join(dir, 'dangling.txt'));
    const decide = (p: string) => classifyToolUse({ tool_name: 'Edit', tool_input: { file_path: join(dir, p) } });
    expect(decide('a.txt')).toMatchObject({ rule: 'G7' });
    expect(decide('d/x')).toMatchObject({ rule: 'G1' });
    expect(decide('dangling.txt')).toMatchObject({ rule: 'G7' });
  });
  it('T107 review #10: NotebookEdit is canonicalised through notebook_path, and a file tool without a path is allowed', () => {
    const nb = (notebook_path: string) => classifyToolUse({ tool_name: 'NotebookEdit', tool_input: { notebook_path }, cwd: '/repo' });
    expect(nb('backend/./data/n.ipynb')).toMatchObject({ decision: 'deny', rule: 'G1' });
    expect(nb('notes/n.ipynb').decision).toBe('allow');
    expect(classifyToolUse({ tool_name: 'Write' }).decision).toBe('allow');
    expect(classifyToolUse({ tool_name: 'Bash' }).decision).toBe('allow');
  });
  it('an unknown tool or empty input is allowed', () => {
    expect(classifyToolUse({}).decision).toBe('allow');
  });
});

const staged = (p: Partial<Parameters<typeof classifyStaged>[0]>) => ({ paths: [], deleted: [], added: [], removed: [], ...p });
const L = (path: string, ...texts: string[]) => texts.map((text) => ({ path, text }));

describe('classifyStaged: one-way doors at commit time (git pre-commit)', () => {
  it('refuses photos, audio and PDFs outside the synthetic fixture folders', { meta: { guards: ['R18.1'] } }, () => {
    const synthetic = { manifests: { 'qa/fixtures/images': { 'sheet-1.png': 'aa11' } }, blobSha: { 'qa/fixtures/images/sheet-1.png': 'aa11' }, regenerated: { 'qa/fixtures/images/sheet-1.png': 'aa11' } };
    const r = classifyStaged(staged({ paths: ['backend/src/x.jpg', 'docs/sheet.PNG', 'qa/fixtures/images/sheet-1.png', 'q1.wav', 'out.pdf'], ...synthetic }), false);
    expect(r.map((x) => `${x.rule} ${x.path}`)).toEqual(['S1 backend/src/x.jpg', 'S1 docs/sheet.PNG', 'S1 q1.wav', 'S1 out.pdf']);
  });
  it('review #13: a fixture image is synthetic only if its folder MANIFEST.json lists it with the same sha256', { meta: { guards: ['R28.1'] } }, () => {
    const path = 'qa/fixtures/images/kid.jpg';
    expect(classifyStaged(staged({ paths: [path], blobSha: { [path]: 'bb22' } }), false)).toEqual([expect.objectContaining({ rule: 'S1', path, reason: expect.stringMatching(/MANIFEST/) })]);
    expect(classifyStaged(staged({ paths: [path], manifests: { 'qa/fixtures/images': { 'kid.jpg': 'aa11' } }, blobSha: { [path]: 'bb22' } }), false).map((x) => x.rule)).toEqual(['S1']);
  });
  it('QD16 (P2 review #9): a listed synthetic file is refused unless its folder\'s generator writes the same bytes', () => {
    const path = 'qa/fixtures/images/sheet-9.png';
    const listed = { paths: [path], manifests: { 'qa/fixtures/images': { 'sheet-9.png': 'aa11' } }, blobSha: { [path]: 'aa11' } };
    expect(classifyStaged(staged({ ...listed, regenerated: { [path]: 'aa11' } }), false)).toEqual([]);
    expect(classifyStaged(staged({ ...listed, regenerated: { [path]: 'cc33' } }), false)).toEqual([expect.objectContaining({ rule: 'S1', path, reason: expect.stringMatching(/generator/) })]);
    expect(classifyStaged(staged({ ...listed, regenerated: {} }), false)).toEqual([expect.objectContaining({ rule: 'S1', path, reason: expect.stringMatching(/generator/) })]);
  });
  it('QD16: each synthetic folder has a fixed generator (not the one its MANIFEST names)', () => {
    expect(generatorFor('qa/fixtures/images/sheet-1.png')).toBe('qa/fixtures/make-images.py');
    expect(generatorFor('qa/fixtures/audio/check.wav')).toBe('qa/fixtures/make-audio.py');
    expect(generatorFor('qa/evals/grading/synthetic/s01-add.png')).toBe('qa/evals/grading/make-set.py');
    expect(generatorFor('qa/fixtures/other/x.png')).toBeUndefined();
  });
  it('T47: a MANIFEST.json lists its synthetic files under "images" or "files" (audio); anything else lists nothing', () => {
    expect(manifestEntries({ images: [{ file: 'a.png', sha256: '1' }] })).toEqual({ 'a.png': '1' });
    expect(manifestEntries({ files: [{ file: 'q.wav', sha256: '2' }] })).toEqual({ 'q.wav': '2' });
    expect(manifestEntries({ audio: [{ file: 'q.wav', sha256: '2' }] })).toEqual({});
    expect(manifestEntries(null)).toEqual({});
  });
  it('review #13: more media types, and an image pasted as base64 into a text file', () => {
    const r = classifyStaged(staged({ paths: ['a.avif', 'b.webm', 'c.ogg', 'd.flac', 'e.m4v', 'f.opus'] }), false);
    expect(r.map((x) => x.rule)).toEqual(['S1', 'S1', 'S1', 'S1', 'S1', 'S1']);
    const pasted = `const img = 'data:image/jpeg;base64,${'A'.repeat(200)}';`;
    expect(classifyStaged(staged({ added: L('web/src/a.ts', pasted) }), false)).toEqual([expect.objectContaining({ rule: 'S1', path: 'web/src/a.ts' })]);
  });
  it('refuses the DB, anything under backend/data, and .env files but not .env.example', { meta: { guards: ['R18.2'] } }, () => {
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
  it('review #6: an added qa-allow( exception silences a check, so it needs the parent; fixtures in the checks tests do not', () => {
    const marker = ['qa', 'allow(C1): reads the old key name'].join('-');
    expect(classifyStaged(staged({ added: L('backend/src/a.ts', `// ${marker}`) }), false)).toEqual([expect.objectContaining({ rule: 'S4', path: 'backend/src/a.ts' })]);
    expect(classifyStaged(staged({ added: L('qa/src/checks/checks.test.ts', `f('a.ts', '// ${marker}')`) }), false)).toEqual([]);
    expect(classifyStaged(staged({ added: L('docs/qa/concepts.md', 'an exception is written qa-allow(<check id>): reason') }), false)).toEqual([]);
  });
  it('review #6: a deleted row is kept only if its id comes back in the same file', () => {
    const s = staged({ removed: L('CLAUDE.md', '| R7 | smoke | x | eval | planned: T49 |'), added: L('docs/qa/verification.md', '| R7 | moved |') });
    expect(classifyStaged(s, false).map((x) => `${x.rule} ${x.path}`)).toEqual(['S4 CLAUDE.md']);
  });
  it('allows ordinary code and doc changes', () => {
    expect(classifyStaged(staged({ paths: ['qa/src/guard.ts', 'CLAUDE.md'], added: L('CLAUDE.md', '| R21 | x | y | test | C7 |') }), false)).toEqual([]);
  });
});
