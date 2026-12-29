import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { main, type Places } from './cli';
import { draftCards, explainRec } from './fixture';
import { readSheet } from './sheet';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const EVALS = at('../../../evals/');
const CLI = at('./cli.ts');
const OLD = 'live-20261212-07c7159-deepseek-low.replies.json';
const NEW = 'live-20261212-63737ad-deepseek-low.replies.json';
const temp = mkdtempSync(join(tmpdir(), 'rubrics-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

const places = (name: string): Places => {
  const cards = join(temp, `${name}.cards.yaml`);
  copyFileSync(join(EVALS, 'rubrics/cards.yaml'), cards);
  return { cards, batches: join(temp, name), practice: join(EVALS, 'practice'), labels: join(EVALS, 'practice/labels.yaml') };
};
// A process of its own, with no key in its environment.
const node = (args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', ...args], { cwd: at('../../../'), encoding: 'utf8', env: { PATH: process.env.PATH } });
const sheet = (rubric: string, batch: number, ...more: string[]) => ['sheet', '--rubric', rubric, '--batch', String(batch), ...more];
const read = (dir: string, name: string) => readSheet(readFileSync(join(dir, name), 'utf8'), name);
// The command in a process of its own, on the places it is given.
const command = (args: string[], p: Places) => node(['--input-type=module', '-e',
  `const m = await import(${JSON.stringify(CLI)}); const r = m.main(${JSON.stringify(args)}, ${JSON.stringify(p)}); console.log(r.out); process.exit(r.code);`]);
const fill = (dir: string, name: string, label: string, reader = '') => writeFileSync(join(dir, name),
  readFileSync(join(dir, name), 'utf8').replace(/^( +label:)$/gm, `$1 ${label}`).replace(/^reader:$/m, `reader: ${reader}`));

describe('eval:rubric as a process', () => {
  // These run on the real places, where the parent's own sheets may be: none may be added.
  const written = () => (existsSync(join(EVALS, 'rubrics/batches')) ? readdirSync(join(EVALS, 'rubrics/batches')) : []);
  const refused = (args: string[], message: RegExp) => {
    const before = written();
    const r = node([CLI, ...args]);
    expect([r.status, r.stderr]).toEqual([1, expect.stringMatching(message)]);
    expect(written()).toEqual(before);
  };

  it('SAFE: a draft card is refused', () => {
    const p = places('draft');
    writeFileSync(p.cards, draftCards(readFileSync(p.cards, 'utf8')));
    const r = command(sheet('E-method', 1), p);
    expect([r.status, r.stdout]).toEqual([1, expect.stringMatching(/E-method is draft-1.*parent approves/)]);
    expect(existsSync(p.batches)).toBe(false);
  });
  it('SAFE: a voice card is refused', () => refused(sheet('V-ask', 1), /V-ask.*Phoenix/));
  it('SAFE: a file outside qa/evals/practice/ is refused', () =>
    refused(sheet('G-leak', 1, '--from', 'evals/rubrics/cards.yaml'), /cards\.yaml is outside qa\/evals\/practice\//));

  it('SAFE: an existing sheet is never overwritten', () => {
    const p = places('again');
    expect(main(sheet('G-leak', 1), p).code).toBe(0);
    const before = readFileSync(join(p.batches, 'g-leak-v1.0-b1.parent.yaml'), 'utf8');
    const r = command(sheet('G-leak', 1), p);
    expect([r.status, r.stdout]).toEqual([1, expect.stringMatching(/b1\.parent\.yaml already exists.*--batch/)]);
    expect(readFileSync(join(p.batches, 'g-leak-v1.0-b1.parent.yaml'), 'utf8')).toBe(before);
  });
});

describe('eval:rubric', () => {
  it('FAULT: the E-method sheet command excludes calculations printed on the card', { meta: { guards: ['R366.54'] } }, () => {
    const p = { ...places('e-method-card'), practice: mkdtempSync(join(temp, 'practice-')) };
    const from = join(p.practice, OLD);
    writeFileSync(from, JSON.stringify([explainRec('card-collision', [['8 + 5 = □', '数一数。'], ['7 + 6 = □', '凑成十。']])]));
    writeFileSync(join(p.practice, NEW), '[]');
    expect(main(sheet('E-method', 1, '--from', from, '--count', '2'), p)).toEqual({
      code: 1, out: expect.stringContaining('only 1 fresh examples are left, 2 asked'),
    });
    expect(command(sheet('E-method', 1, '--from', from, '--count', '1'), p).status).toBe(0);
    const rows = read(p.batches, 'e-method-v1.0-b1.parent.yaml').rows;
    expect(rows.map((row) => row.show.split('\n')[0])).toEqual(['题目：7 + 6 = □']);
  });

  it('SHEET: writes two sheets, and the next batch and the labelled sheet share nothing', () => {
    const p = places('two');
    expect(main(sheet('E-method', 1, '--count', '10'), p).out).toContain('e-method-v1.0-b1.parent.yaml');
    expect(main(sheet('E-method', 2, '--count', '5'), p).code).toBe(0);
    expect(readdirSync(p.batches)).toHaveLength(4);
    const [one, two] = [1, 2].map((b) => read(p.batches, `e-method-v1.0-b${b}.parent.yaml`).rows);
    expect(read(p.batches, 'e-method-v1.0-b1.second.yaml').rows).toEqual(one);
    const sources = (rows: typeof one) => rows.map((r) => `${r.from}|${r.source}`);
    expect(sources(two).filter((s) => sources(one).includes(s))).toEqual([]);
    expect(sources([...one, ...two]).filter((s) => /63737ad.*\|s\d+-[\w-]+#1$/.test(s))).toEqual([]);
  });

  it('SHEET: --from limits the recording, and the default count is 20', () => {
    const p = places('from');
    expect(main(sheet('G-leak', 1, '--from', join(p.practice, OLD), '--count', '3'), p).code).toBe(0);
    expect(read(p.batches, 'g-leak-v1.0-b1.parent.yaml').rows.map((r) => r.from)).toEqual([OLD, OLD, OLD]);
    expect(main(sheet('G-leak', 2), p).code).toBe(0);
    expect(read(p.batches, 'g-leak-v1.0-b2.parent.yaml').rows).toHaveLength(20);
  });

  it('SAFE: a link out of the recordings, another kind of file and a bad argument are refused', () => {
    const p = { ...places('bad'), practice: mkdtempSync(join(temp, 'practice-')) };
    copyFileSync(join(EVALS, 'practice/labels.yaml'), join(temp, 'outside.json'));
    symlinkSync(join(temp, 'outside.json'), join(p.practice, 'link.json'));
    [OLD, NEW].forEach((f) => copyFileSync(join(EVALS, 'practice', f), join(p.practice, f)));
    writeFileSync(join(p.practice, 'other.json'), '{"a":1}');
    const say = (...args: string[]) => main(args, p).out;
    expect(say(...sheet('G-leak', 1, '--from', join(p.practice, 'link.json')))).toMatch(/outside/);
    expect(say(...sheet('G-leak', 1, '--from', join(p.practice, 'other.json')))).toMatch(/other\.json: not a practice recording/);
    expect(say(...sheet('G-leak', 1, '--from', join(p.practice, 'none.json')))).toMatch(/none\.json: no such file/);
    expect(say(...sheet('C-tone', 1))).toMatch(/no card C-tone.*E-method/);
    expect(say(...sheet('G-leak', 0))).toMatch(/--batch/);
    expect(say(...sheet('G-leak', 1, '--count', 'many'))).toMatch(/--count/);
    expect(say('grade')).toMatch(/Usage/);
    expect(existsSync(p.batches)).toBe(false);
  });

  it('AGREE: the sheets the command wrote are compared once labelled, and status counts them', () => {
    const p = places('agree');
    const agree = () => main(['agree', '--rubric', 'G-leak', '--batch', '1'], p);
    expect(agree().out).toMatch(/no sheets for batch 1/);
    main(sheet('G-leak', 1, '--count', '4'), p);
    expect(agree().out).toMatch(/reader: write person or agent/);
    fill(p.batches, 'g-leak-v1.0-b1.parent.yaml', 'PASS');
    fill(p.batches, 'g-leak-v1.0-b1.second.yaml', 'PASS', 'agent');
    expect(agree().out).toContain('4 of 4 agreed');
    expect(main(['status'], p).out).toContain('batch 1 g-leak-v1.0: parent 4 of 4 labelled, second 4 of 4');
  });

  it('VERSION: after a version change the old labels are refused', () => {
    const p = places('old');
    main(sheet('G-leak', 1, '--count', '2'), p);
    const doc = parse(readFileSync(p.cards, 'utf8'));
    doc.cards[1].history.push({ ...doc.cards[1].history[1], version: '1.1' });
    writeFileSync(p.cards, stringify(doc));
    expect(main(['agree', '--rubric', 'G-leak', '--batch', '1'], p).out).toMatch(/do not count.*confirm or redo/);
    expect(main(['status'], p).out).toContain('labels that do not count: 0 (g-leak-v1.0)');
  });

  it('SAFE: nothing here can call a model', () => {
    const imports = readdirSync(at('.')).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .flatMap((f) => readFileSync(at(f), 'utf8').match(/^import (?!type ).*$/gm) ?? []);
    expect(imports.length).toBeGreaterThan(5);
    expect(imports.filter((line) => /provider|judge-|practice-jobs|replies|backend\/|node:https?|child_process/.test(line))).toEqual([]);
  });
});
