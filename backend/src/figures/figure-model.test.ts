import { afterEach, describe, expect, it } from 'vitest';
import { observe, seeded, sha, violations, type Snap, type Want } from './model-check';
import { ATTEMPT, history, openWorld, postAttempts, reopen, stageRef, type World } from './test-harness';
import { png } from './test-images';

// Bounded model: two printed questions with the SAME stem and different figures (A: answer 2, B: answer 4) on one
// sheet. 2 upload completion orders x 2 save orders = 4 runs; each run walks save, reload, replace, reload, retry,
// delete, delete and checks the durable binding after every operation (and after every reopen of the database file).
const A = png(1), B = png(2), C = png(3);
const [hA, hB, hC] = [sha(A), sha(B), sha(C)];

let world: World | undefined;
afterEach(async () => { await world?.close(); world = undefined; });

type Order = { upload: 'AB' | 'BA'; save: 'AB' | 'BA' };
const ORDERS: Order[] = [{ upload: 'AB', save: 'AB' }, { upload: 'AB', save: 'BA' }, { upload: 'BA', save: 'AB' }, { upload: 'BA', save: 'BA' }];

type Run = { w: World; order: Order; failures: string[]; snaps: Record<string, Snap>; deleted: string[] };
type Refs = Record<string, string>;
const SAVED = { rows: { 2: hA, 4: hB }, files: 2 };

const startRun = async (order: Order): Promise<Run> => ({ w: world = await openWorld(), order, failures: [], snaps: {}, deleted: [] });
const check = async (r: Run, op: string, want: Want) => {
  const snap = await observe(r.w, r.deleted);
  r.snaps[op] = snap;
  violations(snap, want).forEach((v) => r.failures.push(`${op} -> ${v}`));
};
const reload = async (r: Run) => { r.w = world = await reopen(r.w); };
const stageAll = async (r: Run) => {
  const refs: Refs = {};
  for (const k of r.order.upload) refs[k] = await stageRef(r.w, { scope: 'w1', occ: k === 'A' ? 1 : 2 }, k === 'A' ? A : B);
  return refs;
};
const att = (k: 'A' | 'B', ref: string) => ({ ...ATTEMPT, worksheetId: 'w1', student: k === 'A' ? '2' : '4', figure: { ref, occ: k === 'A' ? 1 : 2 } });
const save = (r: Run, refs: Refs) => postAttempts(r.w, [...r.order.save].map((k) => att(k as 'A' | 'B', refs[k])));
const rowOf = async (r: Run, student: string) => ((await history(r.w)).rows as { id: string; student: string }[]).find((row) => row.student === student)!;
const remove = async (r: Run, student: string) => {
  const row = await rowOf(r, student);
  await r.w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [row.id] } });
  r.deleted.push(row.id);
};

const saveAndReload = async (r: Run): Promise<Refs> => {
  const refs = await stageAll(r);
  expect((await save(r, refs)).statusCode).toBe(200);
  await check(r, 'save', SAVED);
  await reload(r);
  await check(r, 'reload', SAVED);
  return refs;
};

const replaceAndRetry = async (r: Run, refs: Refs) => {
  const replacement = await stageRef(r.w, { scope: 'w1', occ: 1 }, C);
  const target = await rowOf(r, '2');
  expect((await r.w.app.inject({ method: 'PUT', url: `/api/attempts/${target.id}/figure`, payload: { ref: replacement, occ: 1 } })).statusCode).toBe(200);
  const replaced = { rows: { 2: hC, 4: hB }, files: 2 };
  await check(r, 'replace', replaced);
  await reload(r);
  await check(r, 'replace+reload', replaced);
  expect((await postAttempts(r.w, [att('A', replacement), att('B', refs.B)])).statusCode).toBe(200); // retry the check
  await check(r, 'retry', replaced);
  expect((await history(r.w)).total).toBe(2); // the retry did not duplicate either item
};

const deleteBoth = async (r: Run) => {
  await remove(r, '2');
  await check(r, 'delete-A', { rows: { 4: hB }, files: 1 });
  await reload(r);
  await check(r, 'delete-A+reload', { rows: { 4: hB }, files: 1 });
  await remove(r, '4');
  await check(r, 'delete-B', { rows: {}, files: 0 });
};

const runModel = async (order: Order): Promise<{ failures: string[]; snaps: Record<string, Snap> }> => {
  const r = await startRun(order);
  await replaceAndRetry(r, await saveAndReload(r));
  await deleteBoth(r);
  return { failures: r.failures, snaps: r.snaps };
};

describe('figure.history: model of two equal stems with distinct figures', () => {
  it.each(ORDERS)('figure.history: model upload %j holds the durable binding after save, reload, replace, retry and delete', async (order) => {
    const { failures } = await runModel(order);
    expect(failures).toEqual([]);
  });
});

describe('figure.history / figure.display: the model fails by name when the server has each seeded fault', () => {
  const real = async () => (await runModel(ORDERS[0])).snaps;

  it('figure.history: a server that merges by text fails only the merge assertion', async () => {
    const s = await real();
    expect(violations(s.save, { rows: { 2: hA, 4: hB }, files: 2 })).toEqual([]);
    expect(violations(seeded.mergeByText(s.save), { rows: { 2: hA, 4: hB }, files: 2 })).toEqual(['figure.history: merged by text']);
  });
  it('figure.display: a server that swaps crops between the two rows fails only the swap assertion', async () => {
    const s = await real();
    expect(violations(seeded.swapCrops(s.save), { rows: { 2: hA, 4: hB }, files: 2 })).toEqual(['figure.display: swapped crops']);
  });
  it('figure.display: a server that still serves a deleted crop fails only the served-deleted assertion', async () => {
    const s = await real();
    expect(violations(s['delete-A'], { rows: { 4: hB }, files: 1 })).toEqual([]);
    expect(violations(seeded.serveDeleted(s['delete-A']), { rows: { 4: hB }, files: 1 })).toEqual(['figure.display: served a deleted crop']);
  });
});
