import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { handleEvent, type EdgeLoader } from './pretool';

const ROOT = resolve(import.meta.dirname, '../../..');
const OFF = { TUTOR_CONTEXT_HOOK: 'off' };
const ev = (tool_name: string, file: string, cwd = ROOT) =>
  JSON.stringify({ tool_name, session_id: 'S', cwd, tool_input: { file_path: file } });
const denied = async (raw: string, rule: string) => expect((await handleEvent(raw, OFF)).stdout).toContain(`[${rule}]`);

describe('T107 review #10: the hook decides on canonical paths, so equivalent spellings agree', () => {
  it.each([
    ['backend/data/x'], ['backend/./data/x'], ['backend/../backend/data/x'], ['backend//data//x'], ['./backend/data/x'],
    ['web/../backend/data/x'], [join(ROOT, 'backend/./data/x')], [`${ROOT}//backend//data/x`],
  ])('G1 through the hook: %s', async (p) => denied(ev('Edit', p), 'G1'));

  it.each([
    ['.env'], ['./.env'], ['web/../.env'], ['.//.env'], [join(ROOT, 'web/../.env')], ['backend/./.env.local'], ['.ENV'],
  ])('G7 through the hook: %s', async (p) => denied(ev('Edit', p), 'G7'));

  it('a relative path is read from the event cwd, not the process cwd', { meta: { guards: ['R188.4'] } }, async () => {
    await denied(ev('Write', 'data/x', join(ROOT, 'backend')), 'G1');
    await denied(ev('Write', '../backend/data/x', join(ROOT, 'web')), 'G1');
  });

  it('a path that escapes the repo keeps its decision; an unrelated outside path is allowed', async () => {
    await denied(ev('Edit', '../../../../../..' + join(ROOT, 'backend', 'data', 'x')), 'G1');
    await denied(ev('Edit', '../outside/.env'), 'G7');
    expect((await handleEvent(ev('Edit', '../outside/notes.md'), OFF)).stdout).toBe('');
  });

  it('delivery targets the canonical path too: an equivalent spelling reaches the resolver as one path', async () => {
    const seen: string[] = [];
    const load: EdgeLoader = async () => (u) => { seen.push(u.tool_input?.file_path ?? ''); return {}; };
    await handleEvent(ev('Edit', 'web/./src/../src/reading/ReadButton.tsx'), {}, load);
    expect(seen).toEqual([join(ROOT, 'web/src/reading/ReadButton.tsx')]);
  });
});
