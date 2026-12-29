import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { main, type Places } from './cli';
import { readSheet } from './sheet';

const evals = fileURLToPath(new URL('../../../evals/', import.meta.url));
const committed = join(evals, 'rubrics/batches');
const root = mkdtempSync(join(tmpdir(), 'rubrics-t154-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const oldParent = 'g-start-v1.0-b1.parent.yaml';
const oldSecond = 'g-start-v1.0-b1.second.yaml';
const read = (dir: string, name: string) => readSheet(readFileSync(join(dir, name), 'utf8'), name);
const args = (cmd: string) => [cmd, '--rubric', 'G-start', '--batch', '1'];
const places = (name: string, files: string[]): Places => {
  const cards = join(root, name + '.yaml');
  const batches = join(root, name);
  copyFileSync(join(evals, 'rubrics/cards.yaml'), cards);
  mkdirSync(batches);
  files.forEach((file) => copyFileSync(join(committed, file), join(batches, file)));
  return { cards, batches, practice: join(evals, 'practice'), labels: join(evals, 'practice/labels.yaml') };
};

it('BATCH: G-start 1.0 batch 1 gives 15 of 20 and the five recorded disagreements', { meta: { guards: ['R372.3'] } }, () => {
  const p = places('historical', [oldParent, oldSecond]);
  const doc = parse(readFileSync(p.cards, 'utf8'));
  const at = doc.cards.findIndex((c: { id: string }) => c.id === 'G-start');
  const card = doc.cards[at];
  const sheet = parse(readFileSync(join(p.batches, oldParent), 'utf8'));
  doc.cards[at] = { ...sheet.card, history: card.history.slice(0, 2) };
  writeFileSync(p.cards, stringify(doc));
  const report = main(args('agree'), p);
  expect(report.code, report.out).toBe(0);
  expect(report.out).toContain('15 of 20 agreed');
  expect(report.out.match(/^x\d+: parent .+, second .+$/gm)).toEqual([
    'x01: parent FAIL, second PASS',
    'x11: parent PASS, second FAIL',
    'x14: parent PASS, second FAIL',
    'x18: parent FAIL, second PASS',
    'x20: parent FAIL, second PASS',
  ]);
});

it('KEEP10: the filled 1.0 labels do not count for G-start 1.1', { meta: { guards: ['R372.4'] } }, () => {
  const p = places('keep10', [oldParent, oldSecond]);
  const status = main(['status'], p);
  expect(status.code, status.out).toBe(0);
  const lines = status.out.split('\n');
  const from = lines.findIndex((line) => line.startsWith('G-start:'));
  const next = lines.findIndex((line, i) => i > from && /^\S/.test(line));
  expect(lines.slice(from, next)).toEqual([
    'G-start: 1.1, approved',
    '  batch 1 g-start-v1.0: parent 20 of 20 labelled, second 20 of 20 (another version: does not count)',
    '  labels that count: 0',
    '  labels that do not count: 40 (g-start-v1.0)',
  ]);
  expect(main(args('agree'), p)).toEqual({ code: 1, out: expect.stringMatching(/labels are for G-start 1\.0 .*card is G-start 1\.1 .*They do not count/) });
});

const hintKeys = (row: { from: string; source: string; show: string }) => [row.from + '|' + row.source, row.show];

it('KEEP10: a new 1.1 pair uses 20 fresh hints from the shared pool', { meta: { guards: ['R372.5'] } }, () => {
  const files = readdirSync(committed).filter((file) => /^g-(?:start|leak)-v1\.0-.*\.yaml$/.test(file));
  const p = places('fresh', files);
  const used = new Set(files.flatMap((file) => read(p.batches, file).rows.flatMap(hintKeys)));
  const made = main(args('sheet'), p);
  expect(made.code, made.out).toBe(0);
  const parent = read(p.batches, 'g-start-v1.1-b1.parent.yaml');
  const second = read(p.batches, 'g-start-v1.1-b1.second.yaml');
  expect(parent.rows).toHaveLength(20);
  expect(second.rows).toEqual(parent.rows);
  expect(parent.rows.every((row) => row.show.includes('提示：') && !row.label && !row.why)).toBe(true);
  expect(parent.rows.flatMap(hintKeys).filter((key) => used.has(key))).toEqual([]);
});
