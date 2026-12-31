import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contextOutcome, defaultDeps, type Deps } from './deliver';
import { emit, handleEvent as handle, type Env, type Event } from '../hooks/pretool';

const ROOT = resolve(import.meta.dirname, '../../..');
const world = defaultDeps(ROOT).load();
const mk = (over: Partial<Deps> = {}): Deps => ({ ...defaultDeps(ROOT), load: () => world, cacheDir: mkdtempSync(join(tmpdir(), 'ctx2-')), ...over });
const ev = (tool_name: string, file: string, session_id = 'S') =>
  JSON.stringify({ tool_name, session_id, tool_input: { file_path: join(ROOT, file) } });
const READ = 'web/src/reading/Remember.tsx';
/** The hook with the real guard and the real resolver edge, bound to these deps. */
const handleEvent = async (raw: string, env: Env, d: Deps) => {
  const result = await handle(raw, env, async () => (u: Event, e: Env) => contextOutcome(u, e, d));
  if (result.stdout) emit(result, () => undefined);
  return result;
};
const reasonOf = (stdout: string) => (stdout ? JSON.parse(stdout).hookSpecificOutput : {});

const tmpRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'ctx2-root-'));
  mkdirSync(join(root, 'web/src/reading'), { recursive: true });
  mkdirSync(join(root, 'qa/src/context'), { recursive: true });
  return root;
};
const editIn = (root: string) => JSON.stringify({ tool_name: 'Edit', session_id: 'S', tool_input: { file_path: join(root, READ) } });

describe('CTX2 pre-write context delivery', () => {
  it('delivers the brief on the first Edit, allows the retry, and re-delivers in a new session', async () => {
    const d = mk();
    const first = reasonOf((await handleEvent(ev('Edit', READ), {}, d)).stdout);
    expect(first.permissionDecision).toBe('deny');
    expect(first.permissionDecisionReason).toContain('reading.receipt.source');
    expect(first.permissionDecisionReason).toContain('j11-review-receipt');
    expect(first.permissionDecisionReason.split('\n').length).toBeLessThanOrEqual(40);
    expect(await handleEvent(ev('Edit', READ), {}, d)).toEqual({ stdout: '', stderr: '' });
    expect(reasonOf((await handleEvent(ev('Edit', READ, 'S2'), {}, d)).stdout).permissionDecision).toBe('deny');
  });

  it('keeps the guard decision first: a protected .env write is the G7 denial, not a brief', async () => {
    const r = reasonOf((await handleEvent(ev('Write', '.env'), {}, mk())).stdout);
    expect(r.permissionDecisionReason).toMatch(/^\[G7\]/);
  });

  it('delivers the unmapped gap once for a new file via Write and MultiEdit', async () => {
    const d = mk();
    const f = 'web/src/reading/NewThing.tsx';
    const r = reasonOf((await handleEvent(ev('MultiEdit', f), {}, d)).stdout);
    expect(r.permissionDecisionReason).toContain('unmapped');
    expect((await handleEvent(ev('Write', f), {}, d)).stdout).toBe('');
  });

  it('does not re-deliver when only the target content changes (consecutive edits, same brief)', async () => {
    const root = tmpRoot();
    const d = mk({ root });
    writeFileSync(join(root, READ), 'one');
    expect((await handleEvent(editIn(root), {}, d)).stdout).toContain('reading.receipt.source');
    writeFileSync(join(root, READ), 'two');
    expect((await handleEvent(editIn(root), {}, d)).stdout).toBe('');
    writeFileSync(join(root, READ), 'three');
    expect((await handleEvent(editIn(root), {}, d)).stdout).toBe('');
  });

  it('re-delivers when the declarations change', async () => {
    const root = tmpRoot();
    const d = mk({ root });
    writeFileSync(join(root, 'qa/src/context/declarations.ts'), 'v1');
    expect((await handleEvent(editIn(root), {}, d)).stdout).not.toBe('');
    expect((await handleEvent(editIn(root), {}, d)).stdout).toBe('');
    writeFileSync(join(root, 'qa/src/context/declarations.ts'), 'v2');
    expect((await handleEvent(editIn(root), {}, d)).stdout).not.toBe('');
  });

  it('re-delivers when the brief for the target changes', async () => {
    const d = mk();
    expect((await handleEvent(ev('Edit', READ), {}, d)).stdout).not.toBe('');
    // Lowest number: a brief cites at most six corrections, and this target may already match that many real ones.
    const added = { id: 'R0', key: 'R0.1', file: READ, line: 1 };
    const changed: typeof world = { ...world, correctionsFor: (paths, ids) => [added, ...world.correctionsFor(paths, ids)] };
    expect((await handleEvent(ev('Edit', READ), {}, { ...d, load: () => changed })).stdout).toContain(`${READ}:1 R0.1`);
  });

  it('delivers per target: a new target in the same session is delivered, the old one stays quiet', async () => {
    const d = mk();
    await handleEvent(ev('Edit', READ), {}, d);
    expect((await handleEvent(ev('Edit', 'backend/src/memory/question.ts'), {}, d)).stdout).toContain('j9-dashboard');
    expect((await handleEvent(ev('Edit', READ), {}, d)).stdout).toBe('');
  });

  it('TUTOR_CONTEXT_HOOK=off allows with no brief (negative control), guard still runs', async () => {
    const env = { TUTOR_CONTEXT_HOOK: 'off' };
    expect((await handleEvent(ev('Edit', READ), env, mk())).stdout).toBe('');
    expect((await handleEvent(ev('Write', '.env'), env, mk())).stdout).toContain('[G7]');
  });

  it('the delivered brief says disabled delivery leaves CTX2 UNPROVEN', async () => {
    expect((await handleEvent(ev('Edit', READ), {}, mk())).stdout).toContain('UNPROVEN');
  });

  it('Bash gets no brief and the guard is unchanged', async () => {
    const bash = (command: string) => JSON.stringify({ tool_name: 'Bash', session_id: 'S', tool_input: { command } });
    expect(await handleEvent(bash('echo hi > web/src/reading/ReadButton.tsx'), {}, mk())).toEqual({ stdout: '', stderr: '' });
    expect((await handleEvent(bash('git push --force origin main'), {}, mk())).stdout).toContain('permissionDecision');
  });

  it('fails open with a warning when the resolver throws, while guard denies still deny', async () => {
    const d = mk({ load: () => { throw new Error('boom'); } });
    const r = await handleEvent(ev('Edit', READ), {}, d);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain('boom');
    expect((await handleEvent(ev('Write', '.env'), {}, d)).stdout).toContain('[G7]');
  });

  it('real module graph: allowed Edit, guarded .env Write and Bash all run through the unmocked guard', async () => {
    const d = mk();
    const bash = JSON.stringify({ tool_name: 'Bash', session_id: 'G', tool_input: { command: 'ls' } });
    expect((await handleEvent(ev('Edit', READ, 'G'), {}, d)).stdout).toContain('Context delivered');
    expect((await handleEvent(ev('Write', '.env', 'G'), {}, d)).stdout).toContain('[G7]');
    expect(await handleEvent(bash, {}, d)).toEqual({ stdout: '', stderr: '' });
  });

  it('real entry point: the sh hook prints the brief for a synthetic Edit event and the G7 denial for .env', async () => {
    const run = (file: string) => spawnSync('sh', [join(ROOT, 'qa/hooks/claude-pretool.sh')], {
      input: JSON.stringify({ tool_name: 'Edit', session_id: `ctx2-${process.pid}-${Date.now()}`, tool_input: { file_path: join(ROOT, file) } }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT }, encoding: 'utf8',
    });
    const a = run(READ);
    expect(a.status).toBe(0);
    expect(a.stdout).toContain('reading.receipt.source');
    expect(run('.env').stdout).toContain('[G7]');
  }, 30000);
});
