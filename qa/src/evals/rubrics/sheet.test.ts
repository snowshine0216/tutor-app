import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { readCards } from './cards';
import { approvedCards } from './fixture';
import { readSheet, renderSheet } from './sheet';

const [card] = readCards(approvedCards(readFileSync(new URL('../../../evals/rubrics/cards.yaml', import.meta.url), 'utf8')), 'cards.yaml');
const examples = [
  { from: 'a.json', source: '20以内#1', show: '题目：# 8 + 5 = □\n讲解：“凑十”: 8 + 2 = 10 # 好 ●●\n提示：- 是: 的' },
  { from: 'a.json', source: 's#2', show: '题目：11 - (        ) = 3\n讲解：yes' },
];
const parent = renderSheet(card, 1, examples, 'parent');
const second = renderSheet(card, 1, examples, 'second');
const labelled = (label: string, text = parent) => text.replace(/^( +label:).*$/m, `$1 ${label}`);
const first = (label: string) => readSheet(labelled(label), 'p.yaml').rows[0].label;

describe('label sheets', () => {
  it('SHEET: both readers get the same examples in the same order, with empty labels', () => {
    const [p, s] = [readSheet(parent, 'p.yaml'), readSheet(second, 's.yaml')];
    expect(p.rows).toEqual(s.rows);
    expect(p.rows).toEqual(examples.map((e, k) => ({ ...e, id: `x${String(k + 1).padStart(2, '0')}`, label: '', why: '' })));
    expect(p).toMatchObject({ rubric: 'E-method', version: '1.0', fingerprint: card.history[0].fingerprint, batch: 1 });
    expect(parse(second)).toHaveProperty('reader');
    expect(parse(parent)).not.toHaveProperty('reader');
  });

  it('SHEET: a sheet shows the card and the examples, and no verdict', () => {
    const doc = parse(second);
    expect(Object.keys(doc)).toEqual(['rubric', 'version', 'fingerprint', 'batch', 'reader', 'card', 'examples']);
    expect(Object.keys(doc.card)).toEqual(['id', 'question', 'scope', 'examples', 'ignore', 'not_applicable', 'checked_by']);
    expect(Object.keys(doc.examples[0])).toEqual(['id', 'from', 'source', 'show', 'sum', 'label', 'why']);
    expect(doc.examples.map((e: { label: unknown; why: unknown }) => [e.label, e.why])).toEqual([[null, null], [null, null]]);
  });

  it('SHEET: a label is PASS, FAIL, NA or empty, with full-width letters and spaces accepted', () => {
    expect(['PASS', 'FAIL', 'NA', '', '~', '""'].map(first)).toEqual(['PASS', 'FAIL', 'NA', '', '', '']);
    expect(['"ＰＡＳＳ　"', '"fail "', 'na'].map(first)).toEqual(['PASS', 'FAIL', 'NA']);
  });

  it('AGREE: an unknown label word is refused with the file, the example and what to write', () => {
    ['yes', 'NO', 'true', 'N/A', '0'].forEach((word) =>
      expect(() => first(word), word).toThrow(/p\.yaml: x01: label .*write PASS, FAIL, NA or leave it empty/));
  });

  it('AGREE: a changed example is refused', () => {
    expect(() => readSheet(parent.replace('yes', 'no'), 'p.yaml')).toThrow(/p\.yaml: x02: the example was changed/);
  });

  it('AGREE: a sheet that cannot be read is refused by name', () => {
    expect(() => readSheet('examples: [', 'p.yaml')).toThrow(/p\.yaml: cannot read.*quotes/);
    expect(() => readSheet('rubric: E-method', 'p.yaml')).toThrow(/p\.yaml: not a label sheet/);
  });
});
