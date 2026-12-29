import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { agreeReport } from './agree';
import { isApproved, readCards } from './cards';
import { readSheet, renderSheet } from './sheet';

const cards = readCards(readFileSync(new URL('../../../evals/rubrics/cards.yaml', import.meta.url), 'utf8'), 'cards.yaml');
const [card] = cards;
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
    expect(Object.keys(doc)).toEqual(['rubric', 'version', 'fingerprint', 'batch', 'count', 'reader', 'card', 'examples']);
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

it('PAIR: newly generated sheets declare their original example count', () => {
  expect(parse(parent).count).toBe(2);
  expect(parse(second).count).toBe(2);
});

const editSheet = (text: string, edit: (doc: ReturnType<typeof parse>) => void) => {
  const doc = parse(text);
  doc.examples.forEach((row: { label: string }) => { row.label = 'PASS'; });
  if ('reader' in doc) doc.reader = 'person';
  edit(doc);
  return stringify(doc);
};
const editedReport = (edit: Parameters<typeof editSheet>[1]) => agreeReport(
  card, readSheet(editSheet(parent, edit), 'p.yaml'), readSheet(editSheet(second, edit), 's.yaml'),
);

it('PAIR: deleting the same row in both sheets is refused', { meta: { guards: ['R366.3'] } }, () => {
  expect(() => editedReport((doc) => { doc.count = 2; doc.examples = doc.examples.slice(0, 1); })).toThrow(/p\.yaml: .*count/);
});

it('PAIR: repeating the same row in both sheets is refused even at the original count', { meta: { guards: ['R366.4'] } }, () => {
  expect(() => editedReport((doc) => { doc.examples = [doc.examples[0], doc.examples[0]]; })).toThrow(/p\.yaml: .*x02/);
});

it('PAIR: an edited card copy is refused even when both sheets match', { meta: { guards: ['R366.5'] } }, () => {
  expect(() => editedReport((doc) => { doc.card.ignore = 'changed'; })).toThrow(/p\.yaml: .*card copy.*fingerprint/);
});

it('FAULT: changing the printed row order in both sheets is refused', { meta: { guards: ['R366.12'] } }, () => {
  expect(() => editedReport((doc) => { doc.examples = [...doc.examples].reverse(); })).toThrow(/p\.yaml: .*x01/);
});

it('FAULT: the raw header contains reader instructions and no verdict', { meta: { guards: ['R366.9', 'R366.77'] } }, () => {
  const header = [
    '# Label sheet. Read the card, then for each example fill label: with PASS, FAIL or NA (does not apply).',
    '# If the evidence is missing, leave label: empty and say why. Put a why: with # or : in quotes.',
    '# Do not change anything else, and do not look at the other sheet.',
  ];
  const beforeRubric = (text: string) => text.slice(0, text.indexOf('rubric:')).trimEnd().split('\n');
  for (const approved of cards.filter(isApproved)) {
    expect(beforeRubric(renderSheet(approved, 1, examples, 'parent')), approved.id).toEqual(header);
    expect(beforeRubric(renderSheet(approved, 1, examples, 'second')), approved.id).toEqual([...header, '# reader: write person or agent.']);
  }
});
