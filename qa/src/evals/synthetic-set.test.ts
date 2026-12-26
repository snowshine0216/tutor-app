// The committed synthetic grading set (qa/evals/grading/synthetic/): valid truth, files that match the manifest, the
// case kinds the spec asks for, and a generator that reproduces the committed bytes from its seed.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { truthErrors, type Truth } from './truth';

const GRADING = fileURLToPath(new URL('../../evals/grading/', import.meta.url));
const SET = join(GRADING, 'synthetic');
const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const files = (dir: string) => readdirSync(dir).sort();
// Compare the exact relative paths and bytes of the generated set, including nested scripted cases.
const fullSet = (dir: string) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .map(entry => relative(dir, join(entry.parentPath, entry.name)) + (entry.isDirectory() ? '/' : '')).sort();
const truths = () => files(SET).filter((f) => f.endsWith('.truth.json')).map((f) => JSON.parse(readFileSync(join(SET, f), 'utf8')) as Truth);
const manifest = () => JSON.parse(readFileSync(join(SET, 'MANIFEST.json'), 'utf8')) as { images: { file: string; sha256: string }[] };

describe('the synthetic grading set', () => {
  it('has about ten cases, each with a photo and a valid truth.json', () => {
    const cases = truths();
    expect(cases.length).toBeGreaterThanOrEqual(10);
    expect(cases.flatMap((t) => truthErrors(t).map((e) => `${t.case}: ${e}`))).toEqual([]);
    expect(cases.map((t) => t.image).sort()).toEqual(files(SET).filter((f) => f.endsWith('.png')));
  });

  it('lists every photo in MANIFEST.json with the sha256 of its bytes (the commit door checks the same)', () => {
    expect(manifest().images.map((e) => [e.file, e.sha256])).toEqual(manifest().images.map((e) => [e.file, sha(join(SET, e.file))]));
  });

  it('covers the spec\'s kinds: blanks, ○ with >/</=, two-step word problems, a cut-off question, pinyin tones, characters', { meta: { guards: ['R6.2'] } }, () => {
    const tags = new Set(truths().flatMap((t) => t.tags));
    expect(['blank', 'compare', 'word-problem', 'cut-off', 'pinyin', 'characters', 'rotated', 'noisy'].filter((g) => !tags.has(g))).toEqual([]);
    expect(truths().some((t) => t.skipped.length > 0)).toBe(true);
    expect(truths().some((t) => t.items.some((it) => /[āáǎàōóǒòūúǔùēéěèīíǐì]/.test(it.answer)))).toBe(true);
  });

  it('includes the ">" read as "<" case (R7): a correct > with a "misread-trap" tag', { meta: { guards: ['R7.1'] } }, () => {
    const traps = truths().filter((t) => t.tags.includes('misread-trap'));
    expect(traps.flatMap((t) => t.items.filter((it) => it.answer === '>' && it.mark === 'right')).length).toBeGreaterThan(0);
  });

  it('T64 (R48): includes a bilingual blank answered in Chinese (大小) and marked right', { meta: { guards: ['R48.5'] } }, () => {
    const bilingual = truths().filter((t) => t.tags.includes('bilingual'));
    expect(bilingual.flatMap((t) => t.items.filter((it) => it.answer === '大小' && it.mark === 'right')).length).toBeGreaterThan(0);
  });

  it('T64 (R49): includes a sheet with knowledge boxes and printed options per question', { meta: { guards: ['R49.5'] } }, () => {
    const sheet = truths().find((t) => t.tags.includes('options')) as Truth;
    expect(sheet.notes?.some((n) => n.startsWith('知识点总结'))).toBe(true);
    expect(sheet.items.every((it) => (it.options ?? []).length >= 2)).toBe(true);
  });

  it('v0.6.2 (R65 R66 R67): includes a ticked choice, the boxes of one blank as one item, and an unlettered 连一连', { meta: { guards: ['R65.5', 'R66.3', 'R67.2'] } }, () => {
    const tagged = (tag: string) => truths().find((t) => t.tags.includes(tag)) as Truth;
    expect(tagged('tick').items.find((it) => it.answer === 'shū')).toMatchObject({ mark: 'right', options: ['sū', 'shū'] });
    expect(tagged('char-boxes').items.map((it) => it.answer)).toContain('是东');
    expect(tagged('char-boxes').items.every((it) => !it.question.includes('□'))).toBe(true);
    const lines = tagged('matching').items;
    expect(lines.filter((it) => it.mark === 'right').length).toBeGreaterThan(0);
    expect(lines.filter((it) => it.mark === 'wrong').length).toBeGreaterThan(0);
  });

  it('includes a 6-question printed worksheet with 2 knowledge boxes and options (s18 regression look-alike)', { meta: { guards: ['R88.3'] } }, () => {
    const sheet = truths().find((t) => t.case === 's18-printed-practice-6q') as Truth;
    expect(sheet.notes?.length).toBe(2);
    expect(sheet.items).toHaveLength(6);
    expect(sheet.items.every((it) => (it.options ?? []).length === 3)).toBe(true);
  });

  it('F1/F2 includes separate two-word dialogue, complete-set and short-predicate photo controls', { meta: { guards: ['R140.3'] } }, () => {
    const sheet = truths().find(t => t.case === 's20-reading-answer-evidence') as Truth;
    expect(sheet?.items.map(it => it.question)).toEqual([
      'Write the two missing words. A: Do you like dumplings? B: Yes, ____',
      'Mia likes fish and corn. What does Mia like? ____',
      'Lucy washes her hands before dinner. What does Lucy do before dinner? ____',
    ]);
  });

  it('includes a 5-question constrained English fill-in worksheet without options (s19 regression look-alike)', { meta: { guards: ['R123.7'] } }, () => {
    const sheet = truths().find((t) => t.case === 's19-english-fills') as Truth;
    expect(sheet.items).toHaveLength(5);
    expect(sheet.items.every((it) => !(it.options ?? []).length)).toBe(true);
    expect(sheet.items.every((it) => it.mark === 'blank' && it.answer === '')).toBe(true);
    expect(sheet.items[2]?.question).toContain('s o u ____');
  });
});

// GitHub's hosted macos-15 runner does not include Apple's on-demand Chinese font assets (/System/Library/AssetsV2/).
// Hosted CI runs all committed-set tests and omits only byte-for-byte regeneration with TUTOR_SKIP_SYNTHETIC_GEN=1.
if (process.env.TUTOR_SKIP_SYNTHETIC_GEN !== '1') {
  describe('make-set.py', () => {
    const out = mkdtempSync(join(tmpdir(), 'qa-synthetic-'));
    afterAll(() => rmSync(out, { recursive: true, force: true }));

    it('is deterministic: the same seed writes the same bytes as the committed set', () => {
      const r = spawnSync('python3', [join(GRADING, 'make-set.py'), '--out', out], { encoding: 'utf8' });
      expect(r.stderr, 'python3 with Pillow and the macOS Chinese fonts are needed').toBe('');
      expect(r.status).toBe(0);
      const generated = fullSet(out);
      expect(generated).toEqual(fullSet(SET));
      expect(generated.filter((f) => !f.endsWith('/') && sha(join(out, f)) !== sha(join(SET, f)))).toEqual([]);
    }, 60_000);
  });
}
