import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { labelName, readCards } from './cards';
import { main, type Places } from './cli';
import { draftCards } from './fixture';
import { readSheet } from './sheet';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'rubrics-t156-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const places = (name: string): Places => {
  const cards = join(root, `${name}.yaml`);
  copyFileSync(at('../../../evals/rubrics/cards.yaml'), cards);
  return { cards, batches: join(root, name), practice: at('../../../evals/practice'), labels: at('../../../evals/practice/labels.yaml') };
};
const args = (cmd: string, rubric: string, batch = 1) => [cmd, '--rubric', rubric, '--batch', String(batch)];
const make = (p: Places, rubric: string, batch = 1) => main([...args('sheet', rubric, batch), '--count', '20'], p);
const read = (dir: string, name: string) => readSheet(readFileSync(join(dir, name), 'utf8'), name);
const keys = (rows: ReturnType<typeof read>['rows']) => rows.flatMap((r) => [`${r.from}|${r.source}`, r.show]);
const startName = (p: Places) =>
  labelName(readCards(readFileSync(p.cards, 'utf8'), p.cards).find((c) => c.id === 'G-start')!);

const bump = (p: Places, rubric: string, version: string) => {
  const doc = parse(readFileSync(p.cards, 'utf8'));
  const card = doc.cards.find((c: { id: string }) => c.id === rubric);
  card.history = [...card.history, { ...card.history.at(-1), version, change: 'test fixture version' }];
  writeFileSync(p.cards, stringify(doc));
};

it('START: the G-start draft cannot be labelled or compared', () => {
  const p = places('draft');
  writeFileSync(p.cards, draftCards(readFileSync(p.cards, 'utf8'), 'G-start'));
  for (const cmd of ['sheet', 'agree']) {
    expect(main(args(cmd, 'G-start'), p)).toEqual({ code: 1, out: expect.stringMatching(/G-start is draft-1.*parent approves/) });
  }
  expect(existsSync(p.batches)).toBe(false);
});

it('START: G-leak and G-start draw from the same hints and exclude each other’s used examples', () => {
  const p = places('shared-hints');
  expect(make(p, 'G-leak').code).toBe(0);
  expect(make(p, 'G-start').code).toBe(0);
  expect(make(p, 'G-leak', 2).code).toBe(0);
  const [leak, start, later] = ['g-leak-v1.0-b1', `${startName(p)}-b1`, 'g-leak-v1.0-b2']
    .map((f) => keys(read(p.batches, `${f}.parent.yaml`).rows));
  expect(start.filter((x) => leak.includes(x))).toEqual([]);
  expect(later.filter((x) => start.includes(x))).toEqual([]);
  expect(read(p.batches, `${startName(p)}-b1.parent.yaml`).rows.every((r) => r.show.includes('提示：'))).toBe(true);
});

it('START: G-start agreement reports no code check', () => {
  const p = places('start-agree');
  expect(make(p, 'G-start').code).toBe(0);
  for (const role of ['parent', 'second']) {
    const file = join(p.batches, `${startName(p)}-b1.${role}.yaml`);
    const labelled = readFileSync(file, 'utf8').replace(/^( +label:)$/gm, '$1 PASS').replace(/^reader:$/m, 'reader: person');
    writeFileSync(file, labelled);
  }
  expect(main(args('agree', 'G-start'), p)).toEqual({ code: 0, out: expect.stringMatching(/20 of 20 agreed[\s\S]*Code check: none for G-start\./) });
});

it('BATCH: both legacy G-leak sheets count and reproduce 17 of 20 and 0 of 3', { meta: { guards: ['R366.17'] } }, () => {
  const report = main(args('agree', 'G-leak'));
  expect(report.code).toBe(0);
  expect(report.out).toContain('17 of 20 agreed');
  expect(report.out).toContain('0 of 3 failures caught');
  expect(report.out).toMatch(/Disagreements \(3\):[\s\S]*x08:[\s\S]*x09:[\s\S]*x12:/);
  // Later G-leak batches add to this count; batch 1 alone gives 40.
  expect(Number(/^G-leak:[\s\S]*?labels that count: (\d+)/m.exec(main(['status']).out)?.[1])).toBeGreaterThanOrEqual(40);
});

it('BATCH: the G-leak batch 1 choice still matches the labelled sheets in order', () => {
  const p = places('batch-one');
  expect(make(p, 'G-leak').code).toBe(0);
  const name = 'g-leak-v1.0-b1.parent.yaml';
  const shown = (dir: string) => read(dir, name).rows.map(({ id, from, source, show }) => ({ id, from, source, show }));
  expect(shown(p.batches)).toEqual(shown(at('../../../evals/rubrics/batches')));
});

it('PAIR: agree refuses truncated legacy sheets that still load and count in status', { meta: { guards: ['R366.76'] } }, () => {
  const p = places('legacy-truncated');
  mkdirSync(p.batches);
  for (const role of ['parent', 'second']) {
    const name = `g-leak-v1.0-b1.${role}.yaml`;
    const doc = parse(readFileSync(at(`../../../evals/rubrics/batches/${name}`), 'utf8'));
    expect(doc).not.toHaveProperty('count');
    doc.examples = doc.examples.slice(0, -1);
    writeFileSync(join(p.batches, name), stringify(doc));
    expect(read(p.batches, name).rows).toHaveLength(19);
  }
  expect(main(['status'], p)).toEqual({ code: 0, out: expect.stringContaining('labels that count: 38') });
  expect(main(args('agree', 'G-leak'), p)).toEqual({ code: 1, out: expect.stringMatching(/parent\.yaml:.*20.*19.*restore/) });
});

it('FAULT: all four voice cards are refused for sheets', { meta: { guards: ['R366.8'] } }, () => {
  const p = places('voice');
  for (const rubric of ['V-progress', 'V-letter', 'V-ask', 'T-step']) {
    expect(main(args('sheet', rubric), p)).toEqual({ code: 1, out: expect.stringMatching(new RegExp(`${rubric}.*Phoenix`)) });
  }
  expect(existsSync(p.batches)).toBe(false);
});

it('FAULT: a new version does not reuse a batch from an older version', { meta: { guards: ['R366.11'] } }, () => {
  const p = places('older');
  expect(make(p, 'G-leak').code).toBe(0);
  const used = keys(read(p.batches, 'g-leak-v1.0-b1.parent.yaml').rows);
  bump(p, 'G-leak', '1.1');
  expect(make(p, 'G-leak').code).toBe(0);
  const current = keys(read(p.batches, 'g-leak-v1.1-b1.parent.yaml').rows);
  expect(current.filter((x) => used.includes(x))).toEqual([]);
});

it('FAULT: an unreadable --from names the non-JSON file', { meta: { guards: ['R366.14'] } }, () => {
  const p = places('not-json');
  expect(main([...args('sheet', 'G-leak'), '--from', join(p.practice, 'labels.yaml')], p)).toEqual({
    code: 1, out: expect.stringMatching(/labels\.yaml: not JSON/),
  });
});

it('FAULT: plan B does not describe all the cards as draft v1', { meta: { guards: ['R366.16'] } }, () => {
  const plan = readFileSync(at('../../../../tasks/plan-tutor-error-analysis.md'), 'utf8');
  expect(plan).not.toContain('All are draft v1');
});
