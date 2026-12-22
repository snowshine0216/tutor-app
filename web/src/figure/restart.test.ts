import { afterEach, expect, it, vi } from 'vitest';
import { gradeForTool } from '../talk/ToolPanels';
import { loadFiguresFlag } from './enabled';

vi.mock('../photo', () => ({ shrinkPhoto: async () => ({ base64: 'photo', mime: 'image/jpeg' }) }));
afterEach(() => vi.unstubAllGlobals());

it('grade delivery skips stalled settings', { meta: { guards: ['R218.2'] } }, async () => {
  const grade = { features: { figures: false }, items: [], worksheetId: 'w', subject: 'math', title: 'test' };
  const fetch = vi.fn((url: string) => url === '/api/grade' ? Promise.resolve(Response.json(grade)) : new Promise<Response>(() => {}));
  vi.stubGlobal('fetch', fetch);
  const result = gradeForTool({} as File);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(fetch.mock.calls.length).toBe(1);
  expect(await result).toMatchObject({ ok: true });
});

it('settings reflect restart without reload', { meta: { guards: ['R218.1'] } }, async () => {
  const settings = (figures: boolean) => Response.json({ features: { figures } });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(settings(true)).mockResolvedValueOnce(settings(false)));
  expect(await loadFiguresFlag()).toBe(true);
  expect(await loadFiguresFlag()).toBe(false);
});
