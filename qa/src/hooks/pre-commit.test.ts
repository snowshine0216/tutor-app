import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The real hook, run in a throwaway repo (T57, Codex P1–P2 #2): git quotes non-ASCII paths by default
// ("docs/\347\273\203\344\271\240.jpg"), and a quoted name no longer ends in .jpg.
const HOOK = fileURLToPath(new URL('./pre-commit.ts', import.meta.url));
const TSX = fileURLToPath(new URL('../../../node_modules/.bin/tsx', import.meta.url));
const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const repoWith = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-hook-'));
  dirs.push(dir);
  spawnSync('git', ['init', '-q'], { cwd: dir });
  Object.entries(files).forEach(([p, text]) => {
    mkdirSync(join(dir, p, '..'), { recursive: true });
    writeFileSync(join(dir, p), text);
    spawnSync('git', ['add', '--', p], { cwd: dir });
  });
  return dir;
};
const runHook = (cwd: string) => spawnSync(TSX, [HOOK], { cwd, encoding: 'utf8', env: { ...process.env, QA_APPROVED_GATE_CHANGE: '' } });

describe('pre-commit (the real hook on a staged index)', () => {
  it('T57: refuses a photo whose name is not ASCII (git quotes it unless asked not to)', { meta: { guards: ['R38.1'] } }, () => {
    const r = runHook(repoWith({ 'docs/练习.jpg': 'not really a jpeg' }));
    expect(r.stderr).toContain('S1');
    expect(r.stderr).toContain('docs/练习.jpg');
    expect(r.status).toBe(1);
  });

  it('T57: reads a key line in a file whose name is not ASCII', () => {
    const r = runHook(repoWith({ 'docs/说明.md': `token = "${'Ab3x'.repeat(6)}"\n` }));
    expect(r.stderr).toContain('docs/说明.md');
    expect(r.status).toBe(1);
  });

  it('lets an ordinary non-ASCII doc through', () => {
    const r = runHook(repoWith({ 'docs/说明.md': '作业说明\n' }));
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
  });
});

it.each([['staged', 0], ['unstaged', 1]])('T57 X3-13: validates %s bytes against the indexed generator', (bytes, status) => {
  const generator = 'qa/fixtures/make-images.py';
  const script = (text: string) => `import sys, pathlib\n(pathlib.Path(sys.argv[2]) / "test.png").write_text("${text}")\n`;
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const dir = repoWith({
    [generator]: script('staged'),
    'qa/fixtures/images/test.png': bytes,
    'qa/fixtures/images/MANIFEST.json': JSON.stringify({ images: [{ file: 'test.png', sha256 }] }),
  });
  writeFileSync(join(dir, generator), script('unstaged'));
  const r = runHook(dir);
  expect(r.status, r.stderr).toBe(status);
});
