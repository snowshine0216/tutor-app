import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { handleEvent, type EdgeLoader } from './pretool';

const ROOT = resolve(import.meta.dirname, '../../..');
const ev = (tool_name: string, file: string, extra: object = {}) =>
  JSON.stringify({ tool_name, session_id: 'S', tool_input: { file_path: file }, ...extra });
const NORMAL = join(ROOT, 'web/src/reading/ReadButton.tsx');
const OFF = { TUTOR_CONTEXT_HOOK: 'off' };

const brokenLoader = (): EdgeLoader => {
  const f = join(mkdtempSync(join(tmpdir(), 'ctx-broken-')), 'resolver.ts');
  writeFileSync(f, 'export const edge = ;\n');
  return async () => (await import(pathToFileURL(f).href)).edge;
};

describe('T107 review #14: the guard never depends on the context resolver', () => {
  it('a syntax error in the resolver module still denies .env and allows a normal edit with a warning', { meta: { guards: ['R187.1'] } }, async () => {
    const load = brokenLoader();
    expect((await handleEvent(ev('Write', join(ROOT, '.env')), {}, load)).stdout).toContain('[G7]');
    const ok = await handleEvent(ev('Edit', NORMAL), {}, load);
    expect(ok.stdout).toBe('');
    expect(ok.stderr).toContain('context delivery skipped (fail open)');
  });

  it('TUTOR_CONTEXT_HOOK=off never imports the resolver, and neither do denied writes or Bash', { meta: { guards: ['R187.2'] } }, async () => {
    const load = vi.fn<EdgeLoader>(async () => () => ({}));
    expect((await handleEvent(ev('Edit', NORMAL), OFF, load)).stdout).toBe('');
    await handleEvent(ev('Write', join(ROOT, '.env')), {}, load);
    await handleEvent(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls' } }), {}, load);
    expect(load).not.toHaveBeenCalled();
    await handleEvent(ev('Edit', NORMAL), {}, load);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('a throwing resolver edge fails open too', async () => {
    const r = await handleEvent(ev('Edit', NORMAL), {}, async () => () => { throw new Error('edge boom'); });
    expect(r).toEqual({ stdout: '', stderr: 'context delivery skipped (fail open): edge boom\n' });
  });
});
