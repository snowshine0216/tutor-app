import { describe, expect, it } from 'vitest';
import { coverageCheck, MAP_PATH } from './coverage';
import type { SourceFile } from './types';

const f = (path: string, ...lines: string[]): SourceFile => ({ path, text: lines.join('\n') });

const nav = f('web/src/nav.ts',
  "export const CHILD_TABS = [{ path: '/check', zh: '检查作业', en: 'Check' }, { path: '/talk', zh: '聊一聊', en: 'Talk' }];",
  "export const PARENT_TABS = [{ path: '/parent/trace', zh: '调用记录', en: 'Calls' }];");
const routes = f('backend/src/routes/grade.ts',
  "  app.post('/api/grade', async (req, reply) => {",
  "  app.get<{ Params: { id: string } }>('/api/trace/:id', async (req) => {",
  "  app.get('/ws/voice', { websocket: true }, (socket) => {",
  "  app.get('/api/usage/calls', async () => {",
  "  app.get('/api/usage/facets', async () => {");
const map = (...features: string[]) => f(MAP_PATH, '# map', '', '## Features', '', ...features, '', '## Other', '- `/api/elsewhere`');
const FULL = '- [J1](./j1.md) covers it. Routes: `/check`, `/talk`, `/parent/trace`, `/api/grade`, `/api/trace/:id`, `/ws/voice`, `/api/usage/calls`, `/api/usage/facets`.';
const found = (files: SourceFile[]) => coverageCheck.run(files).map((x) => `${x.path}:${x.line} ${x.message.split(': ')[0]}`);

describe('C6 coverageCheck: the verification map names every nav tab and every /api and /ws route', () => {
  it('is clean when every tab and route is named', () => {
    expect(found([nav, routes, map(FULL)])).toEqual([]);
  });

  it('flags a route the map does not name, at the line that declares it', () => {
    const missing = FULL.replace(', `/api/grade`', '');
    expect(found([nav, routes, map(missing)])).toEqual(['backend/src/routes/grade.ts:1 /api/grade is not in the verification map']);
  });

  it('T57 (C6): flags a route with a nested generic type, or declared over several lines, at its line', () => {
    const more = f('backend/src/routes/more.ts',
      "  app.get<{ Querystring: Partial<Filters> }>('/api/nested', async () => {",
      '  app.post(',
      '    "/api/split",',
      '    async () => {');
    expect(found([nav, routes, more, map(FULL)])).toEqual([
      'backend/src/routes/more.ts:1 /api/nested is not in the verification map',
      'backend/src/routes/more.ts:2 /api/split is not in the verification map',
    ]);
  });

  it('flags a nav tab the map does not name', () => {
    const missing = FULL.replace(', `/talk`', '');
    expect(found([nav, routes, map(missing)])).toEqual(['web/src/nav.ts:1 tab /talk is not in the verification map']);
  });

  it('accepts a route listed under "Not driven yet", the honest place for a route no journey drives', () => {
    const missing = FULL.replace(', `/api/grade`', '');
    const notDriven = ['', '## Not driven yet', '', '- `/api/grade`: no journey grades yet.'];
    expect(found([nav, routes, f(MAP_PATH, map(missing).text, ...notDriven)])).toEqual([]);
  });

  it('ignores routes named outside the Features and Not driven yet sections', () => {
    const missing = FULL.replace(', `/api/grade`', '');
    const elsewhere = f(MAP_PATH, map(missing).text, '', '## Gotchas', '', '- `/api/grade` is mentioned here only.');
    expect(found([nav, routes, elsewhere])).toEqual(['backend/src/routes/grade.ts:1 /api/grade is not in the verification map']);
  });

  it('flags a path the map names that is neither a tab nor a route (a stale or mistyped map)', () => {
    const stale = FULL.replace('`/api/grade`', '`/api/grade`, `/api/models`');
    expect(found([nav, routes, map(stale)])).toEqual([`${MAP_PATH}:5 /api/models is named in the map but is not a tab or a route`]);
  });

  it('P2 review #6: finds routes declared with any receiver and any quotes', () => {
    const more = f('backend/src/routes/more.ts', 'fastify.get("/api/double", h);', 'server.post(`/api/back`, h);', "  app.delete<{ P: 1 }>('/api/typed/:id', h);");
    expect(found([nav, routes, more, map(FULL)])).toEqual([
      'backend/src/routes/more.ts:1 /api/double is not in the verification map',
      'backend/src/routes/more.ts:2 /api/back is not in the verification map',
      'backend/src/routes/more.ts:3 /api/typed/:id is not in the verification map',
    ]);
  });

  it('P2 review #6: refuses wildcards, which would cover routes nobody has looked at', () => {
    const wild = f(MAP_PATH, map(FULL.replace('`/api/usage/calls`, `/api/usage/facets`', '`/api/usage/calls`')).text, '', '## Not driven yet', '', '- `/*`: everything else.');
    expect(found([nav, routes, wild])).toEqual([
      'backend/src/routes/grade.ts:5 /api/usage/facets is not in the verification map',
      `${MAP_PATH}:12 /* is a wildcard`,
    ]);
  });

  it('ignores routes declared in tests', () => {
    expect(found([nav, routes, map(FULL), f('backend/src/routes/x.test.ts', "app.get('/api/only-in-a-test', h)")])).toEqual([]);
  });

  it('fails once when the map is missing, rather than once per route', () => {
    expect(found([nav, routes])).toEqual([`${MAP_PATH}:1 the verification map is missing`]);
  });

  it('has nothing to say about files with no tabs or routes (no map needed)', () => {
    expect(found([f('backend/src/brain/x.ts', 'export const a = 1;')])).toEqual([]);
  });
});
