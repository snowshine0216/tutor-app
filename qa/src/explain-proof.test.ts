// T148: the explain replay counts as evidence only with every question in it and no problem the parent has not accepted.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { acceptedFor } from './evals/explain/accepted';
import { explainInputs } from './explain-proof';
import { OFFLINE, evalGaps, expectedOf } from './proof-coverage';

const ok = { ok: true };
const checks = { 'note-pick': ok, 'calc-or-empty': ok, 'learned-claim': ok, 'hint-leak': ok };
const row = (id: string, change: object = {}) => ({ item: { id }, checks: { ...checks, ...change } });
const failed = { 'hint-leak': { ok: false, detail: 'leaks' } };
const expected = (accepted: string[] = []) => ({ cases: { sheets: [{ cases: [{ id: 'a' }] }, { cases: [{ id: 'b' }] }] }, accepted });
const report = { suite: 'explain', mode: 'replay', sha: 'abc', dirty: false, spentCny: 0, cases: [row('a'), row('b')] };
const gaps = (change: object, want: unknown = expected()) => evalGaps('explain', 'abc', { ...report, ...change }, want).length;

it('REPLAY: a stale, incomplete or failed explain replay proves nothing', { meta: { guards: ['R374.23'] } }, () => {
  expect(OFFLINE.explain).toEqual(['--mode', 'replay']);
  expect(gaps({})).toBe(0);
  const { 'hint-leak': _h, ...short } = checks;
  const wrong = [
    { sha: 'old' }, { dirty: true }, { spentCny: 1 }, { mode: 'live' }, { cases: [] }, { cases: [row('a')] }, { cases: [row('a'), row('a')] },
    { cases: [row('a'), row('c')] }, { cases: [row('a'), row('b', failed)] }, { cases: [row('a'), { item: { id: 'b' }, checks: short }] },
  ];
  expect(wrong.map((change) => gaps(change))).toEqual(wrong.map(() => 1));
  expect(gaps({}, null)).toBe(1);
});

it('REPLAY: an accepted problem passes only as it was accepted, for the recording it was accepted for', { meta: { guards: ['R374.24'] } }, () => {
  const cases = [row('a'), row('b', failed)];
  expect(gaps({ cases }, expected(['b [hint-leak]: leaks']))).toBe(0);
  expect(gaps({ cases }, expected(['b [hint-leak]: other words']))).toBe(1);
  expect(gaps({ cases }, expected(['a [hint-leak]: leaks']))).toBe(1);
  const file = JSON.stringify({ recording: createHash('sha256').update('rec').digest('hex'), by: 'parent', on: '2026-12-29', words: 'ok', problems: [{ id: 'b', check: 'hint-leak', detail: 'leaks', why: 'x' }] });
  expect(acceptedFor('rec', file)).toEqual(['b [hint-leak]: leaks']);
  expect(acceptedFor('another recording', file)).toEqual([]);
  expect(acceptedFor('rec', undefined)).toEqual([]);
});

it('REPLAY: the committed recording has exactly the two problems the parent accepted on 2026-12-29', { meta: { guards: ['R374.25'] } }, () => {
  const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');
  const { accepted } = expectedOf('explain', read) as { accepted: string[] };
  expect(accepted.map((p) => p.split(':')[0])).toEqual(['en4 [calc-or-empty]', 'zh3 [hint-leak]']);
  expect(acceptedFor(read(explainInputs.replies), read(explainInputs.accepted))).toEqual(accepted);
});
