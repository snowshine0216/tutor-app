// T107 review #6: an attempt save binds a crop only to a server-established occurrence, never to caller coordinates.
// T107 review #3: the occurrence is an id the server stamped, so two questions that both print "1." stay apart.
import { afterEach, expect, it } from 'vitest';
import { ATTEMPT, count, openWorld, postAttempts, seedOccurrence, stageRef, type World } from '../figures/test-harness';
import { png } from '../figures/test-images';

let world: World | undefined;
afterEach(async () => { await world?.close(); world = undefined; });

const Q1 = { ...ATTEMPT, question: '数一数，有几个正方体？', worksheetId: 'W' };
const Q2 = { ...ATTEMPT, question: '3 + 4 =', student: '7', correct: '7', right: true, err: '', worksheetId: 'W' };
const noWrite = (w: World) => ({ attempts: count(w, 'attempts'), links: count(w, 'attempt_figures') });
// Worksheet W as the server recorded it when it graded the photo: occurrence 0 is the picture question, 1 is plain text.
const sheet = async () => {
  const w = (world = await openWorld());
  seedOccurrence(w, { scope: 'W', occ: 0, n: 1, question: Q1.question });
  seedOccurrence(w, { scope: 'W', occ: 1, n: 1, question: Q2.question }); // a second section that also prints "1."
  return w;
};

it('T107 review #6: valid ref coordinates with a substituted attempt are rejected by name and write nothing', { meta: { guards: ['R193.1'] } }, async () => {
  const w = await sheet();
  const q1Ref = await stageRef(w, { scope: 'W', occ: 0 }, png(1));
  const res = await postAttempts(w, [{ ...Q2, figure: { ref: q1Ref, occ: 0 } }]);
  expect(res.statusCode).toBe(409);
  expect(res.json()).toMatchObject({ code: 'figure_occurrence_mismatch' });
  expect(noWrite(w)).toEqual({ attempts: 0, links: 0 });
});

it('T107 review #6 control: the genuine pair (its own question text and occurrence) saves with its crop', { meta: { guards: ['R193.2'] } }, async () => {
  const w = await sheet();
  const q1Ref = await stageRef(w, { scope: 'W', occ: 0 }, png(1));
  expect((await postAttempts(w, [{ ...Q1, figure: { ref: q1Ref, occ: 0 } }])).json()).toEqual({ saved: 1 });
  expect(noWrite(w)).toEqual({ attempts: 1, links: 1 });
});

it('T107 review #6: staging names an occurrence the server recorded; an unrecorded one is refused by name with no file', { meta: { guards: ['R193.3'] } }, async () => {
  const w = await sheet();
  const res = await w.app.inject({ method: 'POST', url: '/api/figures', payload: { scope: 'W', occ: 5, mime: 'image/png', image: png(1).toString('base64') } });
  expect([res.statusCode, res.json().code]).toEqual([404, 'figure_occurrence_unknown']);
  expect(count(w, 'figures')).toBe(0);
});

it('T107 review #6: a save with a missing marker or an unrecorded occurrence is held to the same record', { meta: { guards: ['R193.4'] } }, async () => {
  const w = await sheet();
  const other = await postAttempts(w, [{ ...Q2, figure: { missing: true, occ: 0 } }]); // Q2's text against Q1's occurrence
  expect([other.statusCode, other.json().code]).toEqual([409, 'figure_occurrence_mismatch']);
  const unknown = await postAttempts(w, [{ ...Q1, figure: { missing: true, occ: 9 } }]);
  expect([unknown.statusCode, unknown.json().code]).toEqual([404, 'figure_occurrence_unknown']);
  expect(noWrite(w)).toEqual({ attempts: 0, links: 0 });
});

it('T107 review #3: two sections that both print question 1 keep their own crops and their own missing marker, in either save order', { meta: { guards: ['R192.5'] } }, async () => {
  for (const order of [[0, 1], [1, 0]]) {
    const w = await sheet();
    const ref = await stageRef(w, { scope: 'W', occ: 0 }, png(2));
    const byOcc = { 0: { ...Q1, figure: { ref, occ: 0 } }, 1: { ...Q2, figure: { missing: true, occ: 1 } } } as const;
    expect((await postAttempts(w, order.map((o) => byOcc[o as 0 | 1]))).json()).toEqual({ saved: 2 });
    const rows = (await w.app.inject('/api/attempts?size=100')).json().rows as { question: string; figure: { available: boolean; missing?: boolean } }[];
    expect(rows.find((r) => r.question === Q1.question)?.figure.available).toBe(true);
    expect(rows.find((r) => r.question === Q2.question)?.figure).toMatchObject({ available: false, missing: true });
    await w.close();
    world = undefined;
  }
});
