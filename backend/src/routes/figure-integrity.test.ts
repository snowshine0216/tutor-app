import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ATTEMPT, count, history, openWorld, postAttempts, stageRef, type World } from '../figures/test-harness';
import { png } from '../figures/test-images';

let world: World | undefined;
afterEach(async () => { await world?.close(); world = undefined; });
const dir = (w: World) => join(w.config.dataDir, 'figures');
const files = (w: World) => (existsSync(dir(w)) ? readdirSync(dir(w)) : []);

const saved = async (w: World) => {
  const ref = await stageRef(w, { scope: 'w1', occ: 1 }, png(4));
  await postAttempts(w, [{ ...ATTEMPT, worksheetId: 'w1', figure: { ref, occ: 1 } }]);
  const row = (await history(w)).rows[0];
  return { ref, id: row.id as string, url: row.figure.url as string };
};
const MISSING = { available: false, missing: true, occurrence: { scope: 'w1', occ: 1 } };
const reattach = async (w: World, id: string) => {
  const ref = await stageRef(w, { scope: 'w1', occ: 1 }, png(5));
  return w.app.inject({ method: 'PUT', url: `/api/attempts/${id}/figure`, payload: { ref, occ: 1 } });
};

describe('figure.display: a link whose file is gone or altered says missing, not available', () => {
  it('T107 review #13: history reports an absent file as missing with its occurrence, and the picture can be reattached', { meta: { guards: ['R200.1'] } }, async () => {
    const w = world = await openWorld();
    const { id, url, ref } = await saved(w);
    rmSync(join(dir(w), `${ref}.png`));
    expect((await w.app.inject(url)).statusCode).toBe(404);
    expect((await history(w)).rows[0].figure).toEqual(MISSING);
    expect((await reattach(w, id)).statusCode).toBe(200);
    expect((await history(w)).rows[0].figure).toMatchObject({ available: true });
    expect(files(w)).toHaveLength(1);
  });
  it('T107 review #13: a same-size altered file is refused on serve, marks the link broken, and history then says missing', { meta: { guards: ['R200.2'] } }, async () => {
    const w = world = await openWorld();
    const { id, url, ref } = await saved(w);
    writeFileSync(join(dir(w), `${ref}.png`), Buffer.from(png(4).map((b, i) => (i === 40 ? b ^ 0xff : b)))); // same length, other bytes
    expect((await history(w)).rows[0].figure).toMatchObject({ available: true }); // history only stats the file
    expect((await w.app.inject(url)).statusCode).toBe(404);
    expect((await history(w)).rows[0].figure).toEqual(MISSING);
    expect([files(w), count(w, 'figures')]).toEqual([[], 0]);
    expect((await reattach(w, id)).statusCode).toBe(200);
  });
  it('T107 review #13: a truncated file is caught by the history check, and an intact neighbour stays available with its headers', { meta: { guards: ['R200.3'] } }, async () => {
    const w = world = await openWorld();
    const first = await saved(w);
    const ref2 = await stageRef(w, { scope: 'w2', occ: 1 }, png(6));
    await postAttempts(w, [{ ...ATTEMPT, worksheetId: 'w2', figure: { ref: ref2, occ: 1 } }]);
    writeFileSync(join(dir(w), `${first.ref}.png`), png(4).subarray(0, 30));
    const rows = (await history(w)).rows as { id: string; figure: { available: boolean; url?: string } }[];
    expect(rows.map((r) => r.figure.available).sort()).toEqual([false, true]);
    const ok = rows.find((r) => r.figure.available)!;
    const res = await w.app.inject(ok.figure.url!);
    expect([res.statusCode, res.headers['cache-control'], res.headers['x-content-type-options']]).toEqual([200, 'private, no-store', 'nosniff']);
  });
});
