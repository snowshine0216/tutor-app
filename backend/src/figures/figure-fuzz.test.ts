import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterEach, expect, it } from 'vitest';
import { MAX_BYTES } from './image';
import { ATTEMPT, count, openWorld, postAttempts, seedOccurrence, stageRef, type World } from './test-harness';
import { b64, chunk, ihdr, jpeg, png, PNG_SIG, rasterRows } from './test-images';

let world: World | undefined;
afterEach(async () => { await world?.close(); world = undefined; });
const files = (w: World) => (existsSync(join(w.config.dataDir, 'figures')) ? readdirSync(join(w.config.dataDir, 'figures')).length : 0);

const good = { scope: 'w1', occ: 1, mime: 'image/png', image: b64(png(1)) };
const bigDims = (() => { const p = Buffer.from(png(1)); p.writeUInt32BE(60000, 16); p.writeUInt32BE(60000, 20); return p; })();

// [label, body, expected status, expected code]
const CASES: [string, unknown, number, string][] = [
  ['GIF magic bytes', { ...good, image: b64(Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;')) }, 415, 'figure_type_unsupported'],
  ['SVG labelled as png', { ...good, image: b64(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')) }, 415, 'figure_type_unsupported'],
  ['png bytes labelled jpeg', { ...good, mime: 'image/jpeg' }, 400, 'figure_mime_mismatch'],
  ['jpeg bytes labelled png', { ...good, image: b64(jpeg()) }, 400, 'figure_mime_mismatch'],
  ['oversized decoded bytes', { ...good, image: b64(Buffer.concat([png(1), Buffer.alloc(MAX_BYTES)])) }, 413, 'figure_too_large'],
  ['oversized base64 string', { ...good, image: 'A'.repeat(MAX_BYTES * 2) }, 413, 'figure_too_large'],
  ['truncated png', { ...good, image: b64(png(1).subarray(0, 60)) }, 400, 'figure_corrupt'],
  ['truncated jpeg', { ...good, mime: 'image/jpeg', image: b64(jpeg().subarray(0, 14)) }, 400, 'figure_corrupt'],
  ['png with IHDR and IEND but no IDAT', { ...good, image: b64(Buffer.concat([PNG_SIG, chunk('IHDR', ihdr(16, 16)), chunk('IEND', Buffer.alloc(0))])) }, 400, 'figure_corrupt'],
  ['png with a truncated IDAT', { ...good, image: b64(Buffer.concat([PNG_SIG, chunk('IHDR', ihdr(16, 16)), chunk('IDAT', deflateSync(rasterRows(1, 16, 16)).subarray(0, 20)), chunk('IEND', Buffer.alloc(0))])) }, 400, 'figure_corrupt'],
  ['jpeg of 50,000 fill bytes', { ...good, mime: 'image/jpeg', image: b64(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(50000, 0xff), Buffer.from([0xd9])])) }, 400, 'figure_corrupt'],
  ['jpeg with no scan', { ...good, mime: 'image/jpeg', image: b64(Buffer.concat([jpeg().subarray(0, jpeg().indexOf(Buffer.from([0xff, 0xda]))), Buffer.from([0xff, 0xd9])])) }, 400, 'figure_corrupt'],
  ['empty image',{ ...good, image: '' }, 400, 'figure_corrupt'],
  ['not base64', { ...good, image: '!!!not base64!!!' }, 400, 'figure_corrupt'],
  ['bad base64 padding', { ...good, image: b64(png(1)).slice(0, -1) }, 400, 'figure_corrupt'],
  ['dimension bomb', { ...good, image: b64(bigDims) }, 400, 'figure_dimensions'],
  ['tiny image', { ...good, image: b64(png(1, 2, 2)) }, 400, 'figure_dimensions'],
  ['occ as string', { ...good, occ: '1' }, 400, 'bad_request'],
  ['occ as float', { ...good, occ: 1.5 }, 400, 'bad_request'],
  ['occ negative', { ...good, occ: -3 }, 400, 'bad_request'],
  ['occ never recorded', { ...good, occ: 7 }, 404, 'figure_occurrence_unknown'],
  ['scope never recorded', { ...good, scope: 'w9' }, 404, 'figure_occurrence_unknown'],
  ['printed number instead of an id', { scope: 'w1', n: 1, mime: good.mime, image: good.image }, 400, 'bad_request'],
  ['scope number', { ...good, scope: 7 }, 400, 'bad_request'],
  ['scope empty', { ...good, scope: '  ' }, 400, 'bad_request'],
  ['part object', { ...good, part: { a: 1 } }, 400, 'bad_request'],
  ['image number', { ...good, image: 5 }, 400, 'bad_request'],
  ['mime missing', { scope: 'w1', occ: 1, image: good.image }, 400, 'bad_request'],
  ['unknown key', { ...good, path: '/etc/passwd' }, 400, 'bad_request'],
  ['array body', [good], 400, 'bad_request'],
  ['null body', null, 400, 'bad_request'],
];

it('figure.attach: fuzz of staging bodies: each malformed body is a controlled named rejection with no write, and a valid neighbour still stages', async () => {
  const w = world = await openWorld();
  seedOccurrence(w, { scope: 'w1', occ: 1 });
  for (const [label, body, status, code] of CASES) {
    const before = [count(w, 'figures'), files(w)];
    const res = await w.app.inject({ method: 'POST', url: '/api/figures', payload: body as object });
    expect([label, res.statusCode, res.json().code]).toEqual([label, status, code]);
    expect([label, count(w, 'figures'), files(w)]).toEqual([label, ...before]);
    const control = await w.app.inject({ method: 'POST', url: '/api/figures', payload: good });
    expect([label, control.statusCode]).toEqual([label, 201]);
  }
  expect(count(w, 'figures')).toBe(CASES.length);
});

it('figure.attach: fuzz of cross-question refs: a ref only ever binds to its own worksheet, question and part, and a valid neighbour saves', async () => {
  const w = world = await openWorld();
  const ref = await stageRef(w, { scope: 'w1', occ: 1 }, png(1));
  const wrong = [
    { worksheetId: 'w1', figure: { ref, occ: 2 } }, { worksheetId: 'w2', figure: { ref, occ: 1 } },
    { worksheetId: 'w1', figure: { ref, occ: 1, part: '(2)' } }, { worksheetId: 'w1', figure: { ref: ref.toUpperCase(), occ: 1 } },
    { worksheetId: 'w1', figure: { ref: `${ref}x`, occ: 1 } }, { worksheetId: 'w1 ', figure: { ref, occ: 1 } },
    { worksheetId: 'w1', question: '3 + 4 =', figure: { ref, occ: 1 } }, // valid coordinates, another question's text (T107 review #6)
  ];
  for (const a of wrong) {
    const res = await postAttempts(w, [{ ...ATTEMPT, ...a }]);
    expect([[400, 404, 409].includes(res.statusCode), count(w, 'attempts'), count(w, 'attempt_figures')]).toEqual([true, 0, 0]); // 400: a printed part is not an identity and is not accepted
  }
  expect((await postAttempts(w, [{ ...ATTEMPT, worksheetId: 'w1', figure: { ref, occ: 1 } }])).statusCode).toBe(200);
  expect([count(w, 'attempts'), count(w, 'attempt_figures')]).toEqual([1, 1]);
});
