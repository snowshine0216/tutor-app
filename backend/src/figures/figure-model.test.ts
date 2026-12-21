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

const runModel = async (order: Order): Promise<{ failures: string[]; snaps: Record<string, Snap> }> => {
  let w = world = await openWorld();
  const failures: string[] = [];
  const snaps: Record<string, Snap> = {};
  const deleted: string[] = [];
  const check = async (op: string, want: Want) => {
    const snap = await observe(w, deleted);
    snaps[op] = snap;
    violations(snap, want).forEach((v) => failures.push(`${op} -> ${v}`));
  };
  const stageAll = async () => {
    const refs: Record<string, string> = {};
    for (const k of order.upload) refs[k] = await stageRef(w, { scope: 'w1', occ: k === 'A' ? 1 : 2 }, k === 'A' ? A : B);
    return refs;
  };
  const att = (k: 'A' | 'B', ref: string) => ({ ...ATTEMPT, worksheetId: 'w1', student: k === 'A' ? '2' : '4', figure: { ref, occ: k === 'A' ? 1 : 2 } });
  const save = (refs: Record<string, string>) => postAttempts(w, [...order.save].map((k) => att(k as 'A' | 'B', refs[k])));
  const rowOf = async (student: string) => ((await history(w)).rows as { id: string; student: string }[]).find((r) => r.student === student)!;

  const refs = await stageAll();
  expect((await save(refs)).statusCode).toBe(200);
  await check('save', { rows: { 2: hA, 4: hB }, files: 2 });
  w = world = await reopen(w);
  await check('reload', { rows: { 2: hA, 4: hB }, files: 2 });

  const replacement = await stageRef(w, { scope: 'w1', occ: 1 }, C);
  const target = await rowOf('2');
  expect((await w.app.inject({ method: 'PUT', url: `/api/attempts/${target.id}/figure`, payload: { ref: replacement, occ: 1 } })).statusCode).toBe(200);
  await check('replace', { rows: { 2: hC, 4: hB }, files: 2 });
  w = world = await reopen(w);
  await check('replace+reload', { rows: { 2: hC, 4: hB }, files: 2 });

  expect((await postAttempts(w, [att('A', replacement), att('B', refs.B)])).statusCode).toBe(200); // retry the check
  await check('retry', { rows: { 2: hC, 4: hB }, files: 2 });
  expect((await history(w)).total).toBe(2); // the retry did not duplicate either item

  const a = await rowOf('2');
  await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [a.id] } });
  deleted.push(a.id);
  await check('delete-A', { rows: { 4: hB }, files: 1 });
  w = world = await reopen(w);
  await check('delete-A+reload', { rows: { 4: hB }, files: 1 });
  const b = await rowOf('4');
  await w.app.inject({ method: 'POST', url: '/api/attempts/delete', payload: { ids: [b.id] } });
  deleted.push(b.id);
  await check('delete-B', { rows: {}, files: 0 });
  return { failures, snaps };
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
