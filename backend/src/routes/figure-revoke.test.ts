import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ATTEMPT, count, history, openWorld, postAttempts, stageRef, type World } from '../figures/test-harness';
import { png } from '../figures/test-images';

let world: World | undefined;
afterEach(async () => { await world?.close(); world = undefined; });
const files = (w: World) => (existsSync(join(w.config.dataDir, 'figures')) ? readdirSync(join(w.config.dataDir, 'figures')) : []);
const url = (id: string) => `/api/attempts/${id}/figure`;
const status = async (w: World, id: string) => (await w.app.inject(url(id))).statusCode;
const remove = (w: World, ids: string[]) => w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids } });

// The same sheet read in two sessions (two worksheets, one photo identity): identical pixels staged as F1 and F2, each saved
// as its own attempt. A neighbour is another item of the same photo; a look-alike is the same stem with a different figure.
const sameSheetTwice = async (w: World) => {
  const save = async (scope: string, occ: number, pixels: number) => {
    const ref = await stageRef(w, { scope, occ }, png(pixels));
    await postAttempts(w, [{ ...ATTEMPT, worksheetId: scope, figure: { ref, occ } }]);
    const id = (w.db.prepare('SELECT id FROM attempts ORDER BY ts DESC, rowid DESC LIMIT 1').get() as { id: string }).id;
    w.db.prepare('INSERT INTO attempt_figure_sources (attempt_id, source) VALUES (?,?)').run(id, 'photo-abc');
    return id;
  };
  const old = await save('s1', 1, 7);
  const current = await save('s2', 1, 7); // F2: identical pixels, same item identity (source, occurrence, figure hash)
  const neighbour = await save('s2', 2, 8); // another item of the same photo
  const lookalike = await save('s3', 1, 9); // the same stem and occurrence with a different figure
  return { old, current, neighbour, lookalike };
};

describe('figure.display: revocation follows the item identity, not one figure row', () => {
  it('T107 review #8: deleting the visible attempt revokes every superseded link of the same item, and a neighbour stays 200', { meta: { guards: ['R198.1'] } }, async () => {
    const w = world = await openWorld();
    const { old, current, neighbour, lookalike } = await sameSheetTwice(w);
    expect((await history(w)).rows).toHaveLength(3); // the older duplicate is hidden behind the latest
    expect([await status(w, old), await status(w, current)]).toEqual([200, 200]);
    expect((await remove(w, [current])).statusCode).toBe(200);
    expect([await status(w, old), await status(w, current)]).toEqual([404, 404]);
    expect([await status(w, neighbour), await status(w, lookalike)]).toEqual([200, 200]);
    expect(files(w)).toHaveLength(2);
    expect(count(w, 'figures')).toBe(2);
  });
  it('T107 review #8: a bulk deletion revokes the hidden superseded links too, and neighbours stay 200', { meta: { guards: ['R198.2'] } }, async () => {
    const w = world = await openWorld();
    const { old, current, neighbour, lookalike } = await sameSheetTwice(w);
    expect((await remove(w, [current, neighbour])).statusCode).toBe(200);
    expect([await status(w, old), await status(w, current), await status(w, neighbour)]).toEqual([404, 404, 404]);
    expect(await status(w, lookalike)).toBe(200);
    expect(files(w)).toHaveLength(1);
  });
});
