import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ATTEMPT, count, history, openWorld, postAttempts, reopen, seedOccurrence, stage, stageRef, type World } from '../figures/test-harness';
import { b64, jpeg, png } from '../figures/test-images';

let world: World | undefined;
afterEach(async () => { await world?.close(); world = undefined; });
const open = async () => (world = await openWorld());
const files = (w: World) => (existsSync(join(w.config.dataDir, 'figures')) ? readdirSync(join(w.config.dataDir, 'figures')) : []);
const noWrite = (w: World) => ({ attempts: count(w, 'attempts'), links: count(w, 'attempt_figures') });
// Saves one attempt, expects it to be rejected by name, and expects nothing to have been written.
const rejectedSave = async (w: World, body: object, status: number, code: string) => {
  const res = await postAttempts(w, [{ ...ATTEMPT, ...body }]);
  expect([res.statusCode, res.json().code]).toEqual([status, code]);
  expect(noWrite(w)).toEqual({ attempts: 0, links: 0 });
};

// Observed probe (plan C): a synthetic POST with an extra `diagram` object succeeded and GET returned a text-only row.
it('figure.attach: an attempt POST carrying an unknown diagram payload is rejected by name and writes nothing', { meta: { guards: ['R185.2'] } }, async () => {
  const w = await open();
  const res = await postAttempts(w, [{ ...ATTEMPT, worksheetId: 'w1', diagram: { cubes: [[1, 0], [0, 1]] } }]);
  expect(res.statusCode).toBe(400);
  expect(res.json()).toMatchObject({ code: 'figure_payload_rejected' });
  expect(noWrite(w)).toEqual({ attempts: 0, links: 0 });
  expect((await w.app.inject('/api/attempts')).json().total).toBe(0);
});

describe('figure.attach: staging', () => {
  it('figure.attach: stages a PNG and a JPEG crop under an opaque ref and keeps the file apart from traces', async () => {
    const w = await open();
    const a = await stage(w, { scope: 'w1', occ: 1 }, png(1));
    const b = await stage(w, { scope: 'w1', occ: 2 }, jpeg(40, 30), 'image/jpeg');
    expect([a.statusCode, b.statusCode]).toEqual([201, 201]);
    expect(a.json()).toMatchObject({ scope: 'w1', occ: 1, n: 1, part: '', mime: 'image/png', width: 32, height: 32 });
    expect(a.json().ref).toMatch(/^fig_/);
    expect(b.json()).toMatchObject({ mime: 'image/jpeg', width: 40, height: 30 });
    expect(files(w).sort()).toEqual([`${a.json().ref}.png`, `${b.json().ref}.jpg`].sort());
    expect(a.json()).not.toHaveProperty('file'); // no server path leaves the server
  });
  it('figure.history: the figure folder is not the trace folder: clearing traces keeps every crop', async () => {
    const w = await open();
    const ref = await stageRef(w, { scope: 'w1', occ: 1 }, png(1));
    await postAttempts(w, [{ ...ATTEMPT, worksheetId: 'w1', figure: { ref, occ: 1 } }]);
    expect((await w.app.inject({ method: 'DELETE', url: '/api/trace' })).statusCode).toBe(200);
    const row = (await history(w)).rows[0];
    expect((await w.app.inject(row.figure.url)).statusCode).toBe(200);
  });
});

describe('figure.attach: binding with the attempt', () => {
  it('figure.attach: a staged crop is committed with the attempt and the history row serves it private and no-store', async () => {
    const w = await open();
    const bytes = png(2);
    const ref = await stageRef(w, { scope: 'w1', occ: 1 }, bytes);
    expect((await postAttempts(w, [{ ...ATTEMPT, worksheetId: 'w1', figure: { ref, occ: 1 } }])).json()).toEqual({ saved: 1 });
    const row = (await history(w)).rows[0];
    expect(row.figure).toEqual({ available: true, url: `/api/attempts/${row.id}/figure` });
    const img = await w.app.inject(row.figure.url);
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['cache-control']).toBe('private, no-store');
    expect(img.rawPayload.equals(bytes)).toBe(true);
  });
  it('figure.attach: a wrong item, a foreign worksheet, an unknown ref and an expired ref are each rejected by name with no write', async () => {
    const w = await open();
    const ref = await stageRef(w, { scope: 'w1', occ: 1 }, png(3));
    const cases = [
      [{ worksheetId: 'w1', figure: { ref, occ: 2 } }, 409, 'figure_scope_mismatch'],
      [{ worksheetId: 'w2', figure: { ref, occ: 1 } }, 409, 'figure_scope_mismatch'],
      [{ figure: { ref, occ: 1 } }, 409, 'figure_scope_mismatch'],
      [{ worksheetId: 'w1', figure: { ref: 'fig_nope', occ: 1 } }, 404, 'figure_unknown'],
    ] as const;
    for (const [body, status, code] of cases) await rejectedSave(w, body, status, code);
    w.db.prepare('UPDATE figures SET created=0 WHERE id=?').run(ref);
    await rejectedSave(w, { worksheetId: 'w1', figure: { ref, occ: 1 } }, 410, 'figure_expired');
  });
  it('figure.attach: one bad ref rejects the whole save, even beside a valid attempt', async () => {
    const w = await open();
    const ok = await stageRef(w, { scope: 'w1', occ: 1 }, png(4));
    const res = await postAttempts(w, [
      { ...ATTEMPT, worksheetId: 'w1', figure: { ref: ok, occ: 1 } },
      { ...ATTEMPT, worksheetId: 'w1', figure: { ref: 'fig_nope', occ: 2 } },
    ]);
    expect(res.statusCode).toBe(404);
    expect(noWrite(w)).toEqual({ attempts: 0, links: 0 });
  });
  it('figure.attach: a malformed figure object on an attempt is rejected, not ignored', async () => {
    const w = await open();
    for (const figure of [{ ref: 'x', occ: 1, extra: 1 }, { occ: 1 }, { ref: 'x', occ: -1 }, { ref: 'x', n: 1 }, 'fig_x', { missing: false, occ: 1 }]) {
      expect((await postAttempts(w, [{ ...ATTEMPT, worksheetId: 'w1', figure }])).statusCode).toBe(400);
    }
    expect(noWrite(w)).toEqual({ attempts: 0, links: 0 });
  });
});

describe('figure.display: history, restart and revocation', () => {
  it('figure.display: old text-only rows stay readable and report no figure; the binding survives a restart', async () => {
    let w = await open();
    await postAttempts(w, [{ ...ATTEMPT, question: '8 + 5 =', worksheetId: 'old' }]);
    const ref = await stageRef(w, { scope: 'w1', occ: 1 }, png(5));
    await postAttempts(w, [{ ...ATTEMPT, worksheetId: 'w1', figure: { ref, occ: 1 } }]);
    w = world = await reopen(w);
    const rows = (await history(w)).rows;
    expect(rows.map((r: { figure: object }) => r.figure)).toEqual(expect.arrayContaining([{ available: false }, { available: true, url: expect.any(String) }]));
    const visual = rows.find((r: { figure: { available: boolean } }) => r.figure.available);
    expect((await w.app.inject(visual.figure.url)).statusCode).toBe(200);
  });
  it('figure.display: soft deletion revokes the crop (404) and removes its file; a neighbour is untouched (single and bulk)', async () => {
    const w = await open();
    const refs = await Promise.all([1, 2, 3].map((occ) => stageRef(w, { scope: 'w1', occ }, png(10 + occ))));
    await postAttempts(w, refs.map((ref, i) => ({ ...ATTEMPT, worksheetId: 'w1', figure: { ref, occ: i + 1 } })));
    const rows = (await history(w)).rows as { id: string; figure: { url: string } }[];
    expect(rows).toHaveLength(3);
    expect(files(w)).toHaveLength(3);
    const [a, b, c] = rows;
    expect((await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [a.id] } })).statusCode).toBe(200);
    expect((await w.app.inject(a.figure.url)).statusCode).toBe(404);
    expect(files(w)).toHaveLength(2);
    await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [b.id, c.id] } });
    expect([(await w.app.inject(b.figure.url)).statusCode, (await w.app.inject(c.figure.url)).statusCode]).toEqual([404, 404]);
    expect(files(w)).toEqual([]);
    expect(count(w, 'figures')).toBe(0);
  });
  it('figure.display: an image URL for an unknown or text-only attempt is 404', async () => {
    const w = await open();
    await postAttempts(w, [{ ...ATTEMPT, question: '8 + 5 =', worksheetId: 'w9' }]);
    const id = (await history(w)).rows[0].id;
    expect((await w.app.inject(`/api/attempts/${id}/figure`)).statusCode).toBe(404);
    expect((await w.app.inject('/api/attempts/nope/figure')).statusCode).toBe(404);
  });
  it('figure.display: a known visual question saved without a figure says missing, and a later crop for the same item re-attaches it', async () => {
    const w = await open();
    seedOccurrence(w, { scope: 'w1', occ: 3 });
    await postAttempts(w, [{ ...ATTEMPT, worksheetId: 'w1', figure: { missing: true, occ: 3 } }]);
    const row = (await history(w)).rows[0];
    expect(row.figure).toEqual({ available: false, missing: true, occurrence: { scope: 'w1', occ: 3 } });
    const wrong = await stageRef(w, { scope: 'w1', occ: 4 }, png(20));
    const put = (ref: string, occ: number) => w.app.inject({ method: 'PUT', url: `/api/attempts/${row.id}/figure`, payload: { ref, occ } });
    expect((await put(wrong, 4)).json()).toMatchObject({ code: 'figure_scope_mismatch' }); // another question's crop never borrowed
    const right = await stageRef(w, { scope: 'w1', occ: 3 }, png(21));
    expect((await put(right, 3)).statusCode).toBe(200);
    expect((await history(w)).rows[0].figure).toMatchObject({ available: true });
  });
  it('figure.attach: replacing a crop prunes the old file; an unbound homework attempt cannot be given a crop by guesswork', async () => {
    const w = await open();
    const first = await stageRef(w, { scope: 'w1', occ: 1 }, png(30));
    await postAttempts(w, [{ ...ATTEMPT, worksheetId: 'w1', figure: { ref: first, occ: 1 } }, { ...ATTEMPT, question: '8 + 5 =', worksheetId: 'w1' }]);
    const rows = (await history(w)).rows as { id: string; question: string }[];
    const visual = rows.find((r) => r.question !== '8 + 5 =')!;
    const text = rows.find((r) => r.question === '8 + 5 =')!;
    const second = await stageRef(w, { scope: 'w1', occ: 1 }, png(31));
    const put = (id: string, ref: string) => w.app.inject({ method: 'PUT', url: `/api/attempts/${id}/figure`, payload: { ref, occ: 1 } });
    expect((await put(text.id, second)).json()).toMatchObject({ code: 'figure_scope_mismatch' });
    expect((await put(visual.id, second)).statusCode).toBe(200);
    expect(files(w)).toEqual([`${second}.png`]);
    expect((await w.app.inject(`/api/attempts/${visual.id}/figure`)).rawPayload.equals(png(31))).toBe(true);
  });
});
