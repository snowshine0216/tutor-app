import { describe, it, expect } from 'vitest';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../store/db';
import { saveFixture, listFixtures, getFixture, deleteFixture } from './fixtures';

const setup = () => ({ db: openDb(':memory:'), dir: mkdtempSync(join(tmpdir(), 'lab-')) });
const input = { image: Buffer.from('jpegbytes').toString('base64'), mime: 'image/jpeg', subject: 'math',
  truth: [{ n: 1, question: '8+5=', answer: '12' }], note: '第一页' };

describe('lab fixtures', () => {
  it('saves the photo under <dataDir>/lab/ and the truth in the DB', () => {
    const { db, dir } = setup();
    const f = saveFixture(db, dir, input, { id: 'f1', ts: 5 });
    expect(f.imagePath).toBe(join(dir, 'lab', 'f1.jpg'));
    expect(readFileSync(f.imagePath, 'utf8')).toBe('jpegbytes');
    expect(listFixtures(db)).toEqual([{ id: 'f1', ts: 5, subject: 'math', note: '第一页', truth: input.truth }]);
  });
  it('getFixture returns the photo as base64 with its truth', () => {
    const { db, dir } = setup();
    saveFixture(db, dir, input, { id: 'f1', ts: 5 });
    expect(getFixture(db, 'f1')).toMatchObject({ id: 'f1', image: input.image, mime: 'image/jpeg', truth: input.truth });
    expect(getFixture(db, 'nope')).toBeNull();
  });
  it('deleteFixture removes the row and the photo', () => {
    const { db, dir } = setup();
    const f = saveFixture(db, dir, input, { id: 'f1', ts: 5 });
    deleteFixture(db, 'f1');
    expect(listFixtures(db)).toEqual([]);
    expect(existsSync(f.imagePath)).toBe(false);
  });
  it('rejects ids that could escape the lab folder', () => {
    const { db, dir } = setup();
    expect(() => saveFixture(db, dir, input, { id: '../x', ts: 1 })).toThrow();
  });
});
