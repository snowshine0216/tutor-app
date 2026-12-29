import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { main, type Places } from './cli';
import { readSheet } from './sheet';

vi.setConfig({ testTimeout: 30_000 });
const evals = fileURLToPath(new URL('../../../evals/', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'rubrics-t155-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const places = (name: string): Places => {
  const cards = join(root, `${name}.yaml`);
  copyFileSync(join(evals, 'rubrics/cards.yaml'), cards);
  return { cards, batches: join(root, name), practice: join(evals, 'practice'), labels: join(evals, 'practice/labels.yaml') };
};
const sheet = (rubric: string, ...more: string[]) => ['sheet', '--rubric', rubric, '--batch', '1', ...more];
const read = (dir: string, name: string) => readSheet(readFileSync(join(dir, name), 'utf8'), name);
const SCRIPT = /always_right|does_not_understand_en|wrong_once|stuck_one_step|ack_only|interrupts_why|off_topic|early_final|silent/;

it('SHEET: T-lead writes two matching sheets from the teaching recording', { meta: { guards: ['R371.17'] } }, async () => {
  const p = places('lead');
  const made = await main(sheet('T-lead'), p);
  expect(made.code, made.out).toBe(0);
  const parent = read(p.batches, 't-lead-v1.0-b1.parent.yaml');
  expect(parent.rows).toHaveLength(20);
  expect(read(p.batches, 't-lead-v1.0-b1.second.yaml').rows).toEqual(parent.rows);
  expect(parent.rows[0].show).toMatch(/^题目：.+\n她写的：.+\n正确答案：.+\n喵老师：/s);
  expect(parent.rows.every((row) => row.show.includes('她：') && !SCRIPT.test(row.show) && !/⟦|⟧/.test(row.show))).toBe(true);
});

it('SHEET: T-answer takes every asked or dont-understand row and records the real count', { meta: { guards: ['R371.18'] } }, async () => {
  const p = places('answer');
  const made = await main(sheet('T-answer'), p);
  expect(made.out).toMatch(/wrote 7 examples[\s\S]*\(the recording has no more\)/);
  const parent = read(p.batches, 't-answer-v1.0-b1.parent.yaml');
  expect(parse(readFileSync(join(p.batches, 't-answer-v1.0-b1.parent.yaml'), 'utf8')).count).toBe(7);
  expect(parent.rows).toHaveLength(7);
  expect(parent.rows.every((row) => /她：/.test(row.show) && row.show.split('\n').filter((l) => l.startsWith('喵老师：')).length >= 1)).toBe(true);
});

it('SHEET: K-use shows 学习记录 and takes every fitting talk when the recording is short', { meta: { guards: ['R371.19'] } }, async () => {
  const p = places('kuse');
  const made = await main(sheet('K-use'), p);
  expect(made.out).toMatch(/wrote 18 examples[\s\S]*\(the recording has no more\)/);
  const rows = read(p.batches, 'k-use-v1.0-b1.parent.yaml').rows;
  expect(rows).toHaveLength(18);
  expect(rows.every((row) => row.show.includes('学习记录：') && !/expectedNote|noteExpect/.test(row.show))).toBe(true);
});

it('SHEET: talk row ids and sources stay the same on a second run', { meta: { guards: ['R371.20'] } }, async () => {
  const [a, b] = [places('stable-a'), places('stable-b')];
  expect((await main(sheet('T-lead', '--count', '5'), a)).code).toBe(0);
  expect((await main(sheet('T-lead', '--count', '5'), b)).code).toBe(0);
  const keys = (dir: string) => read(dir, 't-lead-v1.0-b1.parent.yaml').rows.map((r) => [r.id, r.from, r.source, r.show]);
  expect(keys(a.batches)).toEqual(keys(b.batches));
});

it('SAFE: --from is refused for the teaching cards, and voice cards stay refused', { meta: { guards: ['R371.21'] } }, async () => {
  const p = places('refuse');
  expect(await main(sheet('T-lead', '--from', join(p.practice, 'labels.yaml')), p)).toEqual({
    code: 1, out: expect.stringMatching(/--from.*T-lead|T-lead.*--from/),
  });
  expect(await main(sheet('V-ask'), p)).toEqual({ code: 1, out: expect.stringMatching(/V-ask.*Phoenix/) });
  expect(existsSync(p.batches)).toBe(false);
});

it('AGREE: a short T-answer sheet is accepted, and status lists the approved card', { meta: { guards: ['R371.22'] } }, async () => {
  const p = places('agree-talk');
  expect((await main(sheet('T-answer'), p)).code).toBe(0);
  for (const role of ['parent', 'second'] as const) {
    const file = join(p.batches, `t-answer-v1.0-b1.${role}.yaml`);
    writeFileSync(file, readFileSync(file, 'utf8').replace(/^( +label:)$/gm, '$1 PASS').replace(/^reader:$/m, 'reader: person'));
  }
  expect(await main(['agree', '--rubric', 'T-answer', '--batch', '1'], p)).toEqual({
    code: 0, out: expect.stringMatching(/7 of 7 agreed[\s\S]*Code check: none for T-answer\./),
  });
  expect((await main(['status'], p)).out).toContain('T-answer: 1.0, approved');
});

it('SHEET: an older card still refuses a short supply', { meta: { guards: ['R371.23'] } }, async () => {
  const p = places('short-old');
  expect(await main(sheet('G-leak', '--count', '200'), p)).toEqual({
    code: 1, out: expect.stringMatching(/only \d+ fresh examples are left, 200 asked/),
  });
});
