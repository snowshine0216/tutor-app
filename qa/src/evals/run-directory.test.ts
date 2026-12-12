import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { reserveRunDir } from './run-directory';

const roots: string[] = [];
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));
const scratch = () => { const root = mkdtempSync(join(tmpdir(), 'tutor-eval-race-')); roots.push(root); return root; };

describe('T57 X3-14: atomically reserve an eval run directory', () => {
  it('concurrent writers preserve distinct complete artifact sets', async () => {
    const root = scratch();
    const source = new URL('./run-directory.ts', import.meta.url).href;
    const processes = Array.from({ length: 4 }, (_, id) => new Promise<string>((done, fail) => {
      const script = `import { reserveRunDir } from ${JSON.stringify(source)};
        import { existsSync, writeFileSync } from 'node:fs';
        import { join } from 'node:path';
        while (!existsSync(${JSON.stringify(join(root, 'start'))})) await new Promise(r => setTimeout(r, 5));
        const dir = reserveRunDir(${JSON.stringify(root)}, 'same-stamp-sha-eval');
        for (const file of ['eval.json', 'report.md', 'replies.json']) writeFileSync(join(dir, file), '${id}');
        process.stdout.write(dir);`;
      const p = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'pipe'] });
      let output = ''; let error = '';
      p.stdout.on('data', (chunk) => { output += chunk; });
      p.stderr.on('data', (chunk) => { error += chunk; });
      p.once('error', fail);
      p.once('exit', (code) => code === 0 ? done(output) : fail(new Error(error)));
    }));
    writeFileSync(join(root, 'start'), 'go');
    const dirs = await Promise.all(processes);
    expect(new Set(dirs).size).toBe(4);
    dirs.forEach((dir, id) => ['eval.json', 'report.md', 'replies.json'].forEach((file) => expect(readFileSync(join(dir, file), 'utf8')).toBe(String(id))));
  });

  it('keeps existing evidence and propagates filesystem errors', () => {
    const root = scratch();
    const first = reserveRunDir(root, 'eval');
    writeFileSync(join(first, 'report.md'), 'first');
    expect(reserveRunDir(root, 'eval')).toBe(join(root, 'eval-2'));
    expect(readFileSync(join(first, 'report.md'), 'utf8')).toBe('first');
    expect(() => reserveRunDir(join(first, 'report.md'), 'eval')).toThrow();
  });
});
