// Misplaced guard metadata is reported under every key that can be read from it.
import { describe, expect, it } from 'vitest';
import { CHECK_FILE, FILE, JOURNEY, meta, read } from './fixture';

const keys = (text: string, path = FILE) => read(text, path).problems.map((p) => p.key);
const body = '() => { expect(1).toBe(1); }';
const test = (options: string) => `it('t', ${options}, ${body});`;
const BOTH = ['R1.1', 'R1.2'];
const note = "{ annotation: [{ type: 'guard', description: 'R1.1' }, { type: 'guard', description: 'R1.2' }] }";
// Every declaration that is recognized but wrong: [file, source].
const FAULTY = [
  [FILE, test("{ meta: { ...shared, guards: ['R1.1', 'R1.2'] } }")],
  [JOURNEY, test(meta("'R1.1', 'R1.2'"))],
  [FILE, test(note)],
  [JOURNEY, test(note.replace('] }', ", { type: 'guard', description: KEY }] }"))],
  [FILE, test(meta("'R1.1', OTHER, 'R1.2'"))],
  [FILE, test(meta("'R1.1', 'R1.2'", ', cases: []'))],
  [CHECK_FILE, "const c = { id: ID, guards: ['R1.1', 'R1.2'], run };"],
  [CHECK_FILE, "const c = { id: 'C1', guards: ['R1.1', OTHER, 'R1.2'], run };"],
];

describe('stray guard metadata', () => {
  it('is reported once per literal key, and without a key only when none can be read', { meta: { guards: ['R239.2'] } }, () => {
    expect(keys(`describe('d', ${meta("'R1.1', 'R1.2'")}, () => {});`)).toEqual(['R1.1', 'R1.2']);
    expect(keys(`const o = ${meta("'R1.1', OTHER, 'R1.1'")};\nit('t', o, ${body});`)).toEqual(['R1.1']);
    expect(keys("const c = { id: 'C1', guards: ['R1.1'] };")).toEqual(['R1.1']);
    expect(keys("const a = { type: 'guard', description: 'R1.3' };")).toEqual(['R1.3']);
    expect(keys("const a = { type: 'guard', description: KEY }; // R")).toEqual([null]);
    expect(keys(`const o = ${meta('KEY')}; // ${FILE}`)).toEqual([null]);
    FAULTY.forEach(([path, text]) => expect(keys(text, path), text).toEqual(BOTH));
    expect(keys(test('{ meta: { ...shared, guards: KEYS } }'))).toEqual([null]);
  });
});
